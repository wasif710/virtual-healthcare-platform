import 'dotenv/config';
import mongoose from 'mongoose';

import createApp from './app.js';
import { connectDatabase } from './config/db.js';
import User from './models/User.js';

const port = Number(process.env.PORT || 5000);

let server;
let isShuttingDown = false;

async function shutdown(exitCode = 0) {
  if (isShuttingDown) return;

  isShuttingDown = true;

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

    // The session store shares this MongoDB connection.
    await mongoose.disconnect();

    clearTimeout(forceExitTimer);
    process.exit(exitCode);
  } catch {
    console.error('Could not shut down cleanly.');
    process.exit(1);
  }
}

async function startServer() {
  try {
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      throw new Error('PORT must be a valid port number.');
    }

    await connectDatabase();

    // Ensure the unique email index exists before accepting requests.
    await User.init();

    const app = createApp();

    server = app.listen(port, '127.0.0.1', () => {
      console.log(`API running at http://localhost:${port}`);
    });

    server.on('error', (error) => {
      console.error(`HTTP server failed: ${error.code || error.name}`);
      void shutdown(1);
    });
  } catch (error) {
    console.error(`Startup failed: ${error.name}`);
    console.error(
      'Check the MongoDB service and server/.env settings: ' +
        'PORT, MONGODB_URI, CLIENT_ORIGIN and SESSION_SECRET.',
    );

    await shutdown(1);
  }
}

process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());

void startServer();