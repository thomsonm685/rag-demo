import mongoose from 'mongoose';
import { describeMongoTarget, localDbHint } from './db-hint.js';
import { env } from './env.js';
import { logger } from './logger.js';

export async function connectDB(): Promise<typeof mongoose> {
  try {
    const conn = await mongoose.connect(env.MONGODB_URI);
    logger.info({ host: conn.connection.host }, 'MongoDB connected');
    return conn;
  } catch (err) {
    const target = describeMongoTarget(env.MONGODB_URI);
    const hint = localDbHint({ engine: 'MongoDB', host: target.host, port: target.port, err });
    logger.fatal(
      { err, target: target.display },
      hint ? `MongoDB connection failed — ${hint}` : 'MongoDB connection failed',
    );
    process.exit(1);
  }
}

export async function disconnectDB(): Promise<void> {
  await mongoose.disconnect();
  logger.info('MongoDB disconnected');
}
