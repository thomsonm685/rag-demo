import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import type { Express } from 'express';

/**
 * Sign-up is closed by default.
 *
 * Its own file because `config/env.ts` parses process.env once at import, so a suite that
 * needs AUTH_ALLOW_SIGNUP=true (auth.test.ts) and one that needs it false cannot share a
 * process.
 *
 * This matters more than a UI check: removing the registration form from the login page
 * is cosmetic, and anyone with curl can still POST to the endpoint. This asserts the
 * server is what refuses.
 */
vi.stubEnv('NODE_ENV', 'test');
vi.stubEnv('JWT_SECRET', 'this-is-a-thirty-two-char-secret-x');
vi.stubEnv('LOG_LEVEL', 'fatal');
vi.stubEnv('RESEND_API_KEY', '');
// Deliberately NOT setting AUTH_ALLOW_SIGNUP — the default is what is under test.

const { MongoMemoryServer } = await import('mongodb-memory-server-core');
const mongo = await MongoMemoryServer.create();
vi.stubEnv('MONGODB_URI', mongo.getUri('auth-closed-test'));

const request = (await import('supertest')).default;
const mongoose = (await import('mongoose')).default;
const { createApp } = await import('../src/app.js');

let app: Express;

beforeAll(async () => {
  await mongoose.connect(mongo.getUri('auth-closed-test'));
  app = createApp();
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

describe('public sign-up is disabled', () => {
  it('refuses POST /api/auth/sign-up/email', async () => {
    const res = await request(app)
      .post('/api/auth/sign-up/email')
      .send({ email: 'intruder@example.com', password: 'password123', name: 'Intruder' });

    expect(res.status).toBe(400);
    expect(res.body.code).toBe('EMAIL_PASSWORD_SIGN_UP_DISABLED');
  });

  it('creates no user when sign-up is refused', async () => {
    await request(app)
      .post('/api/auth/sign-up/email')
      .send({ email: 'intruder2@example.com', password: 'password123', name: 'Intruder' });

    const count = await mongoose.connection
      .db!.collection('user')
      .countDocuments({ email: 'intruder2@example.com' });
    expect(count).toBe(0);
  });

  it('still serves sign-in, so existing accounts are unaffected', async () => {
    const res = await request(app)
      .post('/api/auth/sign-in/email')
      .send({ email: 'nobody@example.com', password: 'whatever123' });

    // 401 for bad credentials, not 400 "sign-in is disabled" — closing registration must
    // not close the door on accounts that already exist.
    expect(res.status).toBe(401);
  });
});

describe('password length', () => {
  it('defaults to 6 so a 7-character password is accepted', async () => {
    const { env } = await import('../src/config/env.js');
    // Better Auth applies minPasswordLength on sign-IN too, so a default of 8 would lock
    // out the seeded demo account with a misleading "wrong password".
    expect(env.AUTH_MIN_PASSWORD_LENGTH).toBeLessThanOrEqual(7);
  });
});
