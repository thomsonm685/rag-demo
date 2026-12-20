/**
 * The second question in a thread used to fail validation.
 *
 * `messages.*.content` was capped at 8000 characters for every turn. That is a sensible
 * limit on something a person types and a wrong one for something the agent writes: a
 * `deep` answer measures 10–15k. So the first question worked, and the second failed —
 * because by then the history carried a real answer.
 *
 * These drive the real middleware over a real Express app, because the bug was in how
 * the rule was wired, not in any function that could be called directly.
 */
import express, { type Request, type Response } from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { chatValidation, validate } from '../src/middleware/validation.js';

const app = express();
app.use(express.json({ limit: '1mb' }));
app.post('/chat', chatValidation, validate, (_req: Request, res: Response) => {
  res.status(200).json({ ok: true });
});

const turn = (role: 'user' | 'assistant', length: number) => ({
  role,
  content: 'x'.repeat(length),
});

describe('chat validation', () => {
  it('accepts a first question', async () => {
    const res = await request(app)
      .post('/chat')
      .send({ messages: [turn('user', 40)] });
    expect(res.status).toBe(200);
  });

  it('accepts a second question after a long answer', async () => {
    // The regression, at the length actually observed in the database (15,455).
    const res = await request(app)
      .post('/chat')
      .send({ messages: [turn('user', 40), turn('assistant', 15_455), turn('user', 30)] });
    expect(res.status).toBe(200);
  });

  it('still holds a person to a shorter question', async () => {
    const res = await request(app)
      .post('/chat')
      .send({ messages: [turn('user', 8_001)] });
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).toMatch(/question cannot exceed/i);
  });

  it('still bounds an answer, just much higher', async () => {
    const res = await request(app)
      .post('/chat')
      .send({ messages: [turn('user', 10), turn('assistant', 60_001)] });
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body)).toMatch(/reply cannot exceed/i);
  });

  it('rejects an empty turn', async () => {
    // Reachable from the UI: stopping a stream immediately leaves an assistant turn
    // with no text, and sending the next question would carry it along.
    const res = await request(app)
      .post('/chat')
      .send({ messages: [turn('user', 10), { role: 'assistant', content: '   ' }] });
    expect(res.status).toBe(400);
  });

  it('accepts the depth and references controls, and rejects bad ones', async () => {
    const good = await request(app)
      .post('/chat')
      .send({ messages: [turn('user', 10)], depth: 'deep', references: 50 });
    expect(good.status).toBe(200);

    const bad = await request(app)
      .post('/chat')
      .send({ messages: [turn('user', 10)], references: 51 });
    expect(bad.status).toBe(400);
  });

  it('carries a long thread without tripping the body limit', async () => {
    // Ten exchanges of a realistic deep answer — the shape this fix has to survive.
    const messages = Array.from({ length: 10 }, () => [turn('user', 60), turn('assistant', 14_000)])
      .flat()
      .slice(0, 20);
    const res = await request(app).post('/chat').send({ messages });
    expect(res.status).toBe(200);
  });
});
