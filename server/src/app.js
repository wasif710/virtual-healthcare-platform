import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import mongoose from 'mongoose';

const app = express();

app.disable('x-powered-by');

app.use(helmet());

app.use(
  cors({
    origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
    credentials: true,
  }),
);

app.use(express.json({ limit: '100kb' }));

app.get('/api/health', async (req, res) => {
  res.set('Cache-Control', 'no-store');

  try {
    if (mongoose.connection.readyState !== 1) {
      throw new Error('Database is disconnected.');
    }

    // Confirm that MongoDB can respond to a request.
    await mongoose.connection.db.admin().ping();

    return res.status(200).json({
      success: true,
      message: 'Virtual Healthcare API is running.',
      database: 'connected',
    });
  } catch {
    return res.status(503).json({
      success: false,
      message: 'Database is unavailable.',
      database: 'unavailable',
    });
  }
});

// Return a consistent response for unknown API routes.
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: 'API route not found.',
  });
});

// Express identifies error middleware by these four arguments.
app.use((error, req, res, next) => {
  if (res.headersSent) {
    return next(error);
  }

  const status = Number.isInteger(error.status) ? error.status : 500;
  const statusCode = status >= 400 && status <= 599 ? status : 500;

  let message = 'Something went wrong. Please try again.';

  if (error.type === 'entity.parse.failed') {
    message = 'Request body contains invalid JSON.';
  } else if (statusCode === 413) {
    message = 'Request body is too large.';
  }

  // Keep internal error details out of API responses.
  console.error(`Request failed: ${error.name || 'Error'} (${statusCode})`);

  return res.status(statusCode).json({
    success: false,
    message,
  });
});

export default app;