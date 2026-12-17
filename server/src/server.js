import 'dotenv/config';

import createApp from './app.js';
import { homeVisitFeeMinor } from './constants/homeVisitRules.js';
import { closePostgres, connectPostgres, verifyOperationalStorage } from './config/postgres.js';
import { verifyDoctorProfileStorage } from './services/doctorProfileStore.js';
import { verifyCareStorage } from './services/careScheduleStore.js';
import { verifyAccountStorage } from './services/accountStore.js';
import { verifySessionStorage } from './config/session.js';
import {
  startConsultationExpiryWorker,
  stopConsultationExpiryWorker,
} from './services/consultationExpiryService.js';

const port = Number(process.env.PORT || 5000);

let server;
let isShuttingDown = false;

async function shutdown(exitCode = 0) {
  if (isShuttingDown) return;

  isShuttingDown = true;
  stopConsultationExpiryWorker();

  // Prevent an unfinished request from blocking shutdown forever.
  const forceExitTimer = setTimeout(() => {
    process.exit(1);
  }, 10000);

  forceExitTimer.unref();

  try {
    if (server?.listening) {
      await new Promise((resolve, reject) => {
        server.close((error) => {
          if (error) {
            reject(error);
            return;
          }

          resolve();
        });
      });
    }

    await closePostgres();

    clearTimeout(forceExitTimer);
    process.exit(exitCode);
  } catch {
    console.error('Could not shut down cleanly.');
    process.exit(1);
  }
}

async function startServer() {
  let stage = 'port configuration';
  try {
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error('PORT must be a valid port number.');
    }
    stage = 'home-visit billing configuration';
    homeVisitFeeMinor();

    stage = 'PostgreSQL connection and core schema';
    if (!(await connectPostgres())) throw new Error('PostgreSQL is required.');
    stage = 'session storage';
    await verifySessionStorage();
    stage = 'account storage';
    await verifyAccountStorage();
    stage = 'operational schema';
    await verifyOperationalStorage();
    stage = 'doctor profile storage';
    await verifyDoctorProfileStorage();
    stage = 'care storage';
    await verifyCareStorage();

    stage = 'HTTP configuration';
    const app = createApp();

    const host = process.env.HOST || (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1');
    stage = 'HTTP listener';
    server = app.listen(port, host, () => {
      startConsultationExpiryWorker();
      console.log(`API running at http://localhost:${port}`);
    });

    server.on('error', (error) => {
      console.error(`HTTP server failed: ${error.code || error.name}`);
      void shutdown(1);
    });
  } catch (error) {
    console.error(`Startup failed during ${stage}.`);
    if (error.code === 'VPH_ADVANCE_BOOKING_SCHEMA_REQUIRED') {
      console.error('Apply server/postgresql/007-advance-booking.sql to the database configured in server/.env, then restart the backend.');
    } else if (error.code === 'VPH_ACCOUNT_SECURITY_SCHEMA_REQUIRED') {
      console.error('Apply server/postgresql/008-account-security.sql to the database configured in server/.env, then restart the backend.');
    } else if (error.code === 'VPH_CONSULTATION_CHAT_SCHEMA_REQUIRED') {
      console.error('Apply server/postgresql/009-consultation-chat.sql to the database configured in server/.env, then restart the backend.');
    } else if (error.code === 'VPH_HOME_VISIT_MATCHING_SCHEMA_REQUIRED') {
      console.error('Apply server/postgresql/010-home-visit-matching.sql to the database configured in server/.env, then restart the backend.');
    } else if (error.code === 'VPH_PHARMACY_SCHEMA_REQUIRED') {
      console.error('Apply server/postgresql/011-pharmacy-fulfillment.sql to the database configured in server/.env, then restart the backend.');
    } else if (error.code === 'VPH_LAB_REPORTS_SCHEMA_REQUIRED') {
      console.error('Apply server/postgresql/012-lab-collection-reports.sql to the database configured in server/.env, then restart the backend.');
    } else if (error.code === 'VPH_HOME_VISIT_BILLING_SCHEMA_REQUIRED') {
      console.error('Apply server/postgresql/013-home-visit-billing.sql to the database configured in server/.env, then restart the backend.');
    } else {
      console.error('Check server/.env and the PostgreSQL setup in server/postgresql/README.md.');
    }

    await shutdown(1);
  }
}

process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());

void startServer();
