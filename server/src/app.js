import express from 'express';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { trustedProxy } from './config/http.js';
import { checkPostgres } from './config/postgres.js';
import cors from 'cors';
import helmet from 'helmet';
import { allowedClientOrigins } from './config/clientOrigins.js';

import { createSessionMiddleware } from './config/session.js';

import authRoutes from './routes/authRoutes.js';
import accountRoutes from './routes/accountRoutes.js';
import adminRoutes from './routes/adminRoutes.js';
import doctorRoutes from './routes/doctorRoutes.js';
import appointmentRoutes from './routes/appointmentRoutes.js';
import healthRoutes from './routes/healthRoutes.js';
import careRoutes from './routes/careRoutes.js';
import emergencyRoutes from './routes/emergencyRoutes.js';
import wellnessRoutes from './routes/wellnessRoutes.js';
import diseaseMapRoutes from './routes/diseaseMapRoutes.js';
import followUpRoutes from './routes/followUpRoutes.js';
import symptomRoutes from './routes/symptomRoutes.js';
import prescriptionRoutes from './routes/prescriptionRoutes.js';
import labRoutes from './routes/labRoutes.js';
import paymentRoutes, { safepayWebhookHandler } from './routes/paymentRoutes.js';

import { AppError } from './utils/AppError.js';

export default function createApp() {
  const app = express();
  app.set('trust proxy', trustedProxy(process.env.TRUST_PROXY));
  if (process.env.NODE_ENV === 'production' && !process.env.CLIENT_ORIGIN) throw new Error('Set CLIENT_ORIGIN to the deployed HTTPS origin.');

  const clientOrigin =
    process.env.CLIENT_ORIGIN || 'http://localhost:5173';

  const parsedOrigin = new URL(clientOrigin);
  if (process.env.NODE_ENV === 'production' && parsedOrigin.protocol !== 'https:') throw new Error('Production CLIENT_ORIGIN must use HTTPS.');

  if (
    !['http:', 'https:'].includes(parsedOrigin.protocol) ||
    parsedOrigin.origin !== clientOrigin
  ) {
    throw new Error(
      'CLIENT_ORIGIN must be a valid HTTP or HTTPS origin.',
    );
  }
  const clientOrigins = allowedClientOrigins({ configuredOrigin: clientOrigin });

  app.disable('x-powered-by');

  app.use(helmet({ contentSecurityPolicy: { directives: {
    imgSrc: ["'self'", 'data:', 'https://tile.openstreetmap.org', 'https://*.tile.openstreetmap.org'],
    upgradeInsecureRequests: process.env.NODE_ENV === 'production' ? [] : null,
  } } }));

  app.use(
    cors({
      origin(origin, callback) {
        callback(null, Boolean(origin && clientOrigins.includes(origin)));
      },
      credentials: true,
      methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'],
      allowedHeaders: ['Content-Type', 'X-CSRF-Token'],
      exposedHeaders: ['Retry-After'],
    }),
  );

  app.post('/api/payments/safepay/webhook', express.raw({ type: 'application/json', limit: '32kb' }), safepayWebhookHandler);
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', async (req, res) => {
    res.set('Cache-Control', 'no-store');

    try {
      if (!await checkPostgres()) throw new Error('Database is disconnected.');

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

  app.get('/api/health/postgres', async (req, res) => {
    res.set('Cache-Control', 'no-store');

    try {
      const ready = await checkPostgres();
      return res.status(ready ? 200 : 503).json({
        success: ready,
        postgres: ready ? 'connected' : 'not configured',
      });
    } catch {
      return res.status(503).json({ success: false, postgres: 'unavailable' });
    }
  });

  app.use('/api', createSessionMiddleware());

  app.use('/api/auth', authRoutes);
  app.use('/api/account', accountRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/doctors', doctorRoutes);
  app.use('/api/appointments', appointmentRoutes);
  app.use('/api/my-health', healthRoutes);
  app.use('/api/care', careRoutes);
  app.use('/api/follow-ups', followUpRoutes);
  app.use('/api/emergencies', emergencyRoutes);
  app.use('/api/wellness', wellnessRoutes);
  app.use('/api/disease-map', diseaseMapRoutes);
  app.use('/api/symptoms', symptomRoutes);
  app.use('/api/prescriptions', prescriptionRoutes);
  app.use('/api/lab-orders', labRoutes);
  app.use('/api/payments', paymentRoutes);

  const clientDirectory = fileURLToPath(new URL('../../client/dist/', import.meta.url));
  if (process.env.SERVE_CLIENT === 'true') {
    if (!existsSync(`${clientDirectory}index.html`)) throw new Error('Build the client before starting with SERVE_CLIENT=true.');
    app.use(express.static(clientDirectory, { index: false, maxAge: '1h' }));
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path === '/api' || req.path.startsWith('/api/') || !req.accepts('html') || /\.[^/]+$/.test(req.path)) return next();
      res.set('Cache-Control', 'no-store');
      return res.sendFile('index.html', { root: clientDirectory });
    });
  }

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
    } else if (error.type === 'encoding.unsupported') {
      statusCode = 415;
      message = 'This request encoding is unsupported.';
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
      ...(error instanceof AppError && error.publicCode ? { code: error.publicCode } : {}),
    });
  });

  return app;
}
