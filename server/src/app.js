import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import mongoose from 'mongoose';

import { createSessionMiddleware } from './config/session.js';
import authRoutes from './routes/authRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import doctorRoutes from './routes/doctorRoutes.js';
import appointmentRoutes from './routes/appointmentRoutes.js';
import { AppError } from './utils/AppError.js';

export default function createApp() {
  const app = express();

  const clientOrigin =
    process.env.CLIENT_ORIGIN || 'http://localhost:5173';

  const parsedOrigin = new URL(clientOrigin);

  if (
    !['http:', 'https:'].includes(parsedOrigin.protocol) ||
    parsedOrigin.origin !== clientOrigin
  ) {
    throw new Error(
      'CLIENT_ORIGIN must be a valid HTTP or HTTPS origin.',
    );
  }

  app.disable('x-powered-by');
  app.use(helmet());

  app.use(
    cors({
      origin: clientOrigin,
      credentials: true,
      methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'],
      allowedHeaders: ['Content-Type', 'X-CSRF-Token'],
      exposedHeaders: ['Retry-After'],
    }),
  );

  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', async (req, res) => {
    res.set('Cache-Control', 'no-store');

    try {
      if (mongoose.connection.readyState !== 1) {
        throw new Error('Database is disconnected.');
      }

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

  app.use('/api', createSessionMiddleware());

  app.use('/api/auth', authRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/doctors', doctorRoutes);
  app.use('/api/appointments', appointmentRoutes);

  app.use((req, res) => {
    res.status(404).json({
      success: false,
      message: 'API route not found.',
    });
  });

  app.use((error, req, res, next) => {
    if (res.headersSent) {
      return next(error);
    }

    res.set('Cache-Control', 'no-store');

    let statusCode = 500;
    let message = 'Something went wrong. Please try again.';

    if (error instanceof AppError) {
      statusCode = error.status;
      message = error.message;
    } else if (error.type === 'entity.parse.failed') {
      statusCode = 400;
      message = 'Request body contains invalid JSON.';
    } else if (error.type === 'entity.too.large') {
      statusCode = 413;
      message = 'Request body is too large.';
    } else if (error.name === 'ValidationError') {
      statusCode = 400;
      message = 'Some information is invalid. Please check your input.';
    } else if (error.code === 11000) {
      statusCode = 409;
      message = 'A record with these details already exists.';
    }

    if (statusCode >= 500) {
      console.error(
        `Request failed: ${error.name || 'Error'} (${statusCode})`,
      );
    }

    return res.status(statusCode).json({
      success: false,
      message,
    });
  });

  return app;
}