import express, { type Express } from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import compression from 'compression';
import rateLimit from 'express-rate-limit';
import { pinoHttp } from 'pino-http';
import { toNodeHandler } from 'better-auth/node';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { globalErrorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { getAuth } from './auth/index.js';
import chatRoutes from './routes/chat.js';
import conversationRoutes from './routes/conversations.js';
import corpusRoutes from './routes/corpus.js';
import documentRoutes from './routes/documents.js';
import { reportRoutes, shareRoutes } from './routes/reports.js';
import userRoutes from './routes/user.js';

export function createApp(): Express {
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(helmet());
  app.use(compression());
  app.use(pinoHttp({ logger }));

  app.use(
    cors({
      origin: [env.FRONTEND_URL],
      credentials: true,
    }),
  );

  app.use(cookieParser());

  // Better Auth owns /api/auth and MUST be mounted before express.json(): it reads the raw
  // request stream, and a body parser that has already consumed it produces empty payloads.
  // The `*splat` named wildcard is Express 5 syntax; Express 4 spells it `/api/auth/*`.
  app.all('/api/auth/*splat', (req, res, next) => {
    void toNodeHandler(getAuth())(req, res).catch(next);
  });

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  app.use(
    '/api',
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 300,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
    }),
  );

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', uptime: process.uptime() });
  });

  app.get('/', (_req, res) => {
    res.redirect(env.FRONTEND_URL);
  });

  app.use('/api/user', userRoutes);
  app.use('/api/chat', chatRoutes);
  app.use('/api/conversations', conversationRoutes);
  app.use('/api/documents', documentRoutes);
  app.use('/api/reports', reportRoutes);
  // Public, and the only route that serves owned content without a session: a report
  // link is meant for someone with no account. The passcode is the second factor and
  // the unlock attempt is rate-limited inside the router.
  app.use('/api/share', shareRoutes);
  // Public: /overview shows the size of the corpus to someone with no account. Counts
  // and tickers only — no filing content and nothing owner-scoped.
  app.use('/api/corpus', corpusRoutes);

  app.use(notFoundHandler);
  app.use(globalErrorHandler);

  return app;
}
