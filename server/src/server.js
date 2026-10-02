import 'dotenv/config';
import mongoose from 'mongoose';
import app from './app.js';
import { connectDatabase } from './config/db.js';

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
          if (error) reject(error);
          else resolve();
        });
      });
    }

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

    // Start accepting requests only after MongoDB connects.
    await connectDatabase();

    server = app.listen(port, '127.0.0.1', () => {
      console.log(`API running at http://localhost:${port}`);
    });

    server.on('error', (error) => {
      console.error(`HTTP server failed: ${error.code || error.name}`);
      void shutdown(1);
    });
  } catch (error) {
    console.error(`Startup failed: ${error.name}`);
    console.error('Check server/.env and the MongoDB service.');

    await shutdown(1);
  }
}

// Close the server and database connection when stopping the app.
process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());

void startServer();