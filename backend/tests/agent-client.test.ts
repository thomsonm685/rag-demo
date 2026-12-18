import { describe, it, expect, afterAll, vi } from 'vitest';
import { createHmac } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

/**
 * The signing contract between this backend and the Python agent.
 *
 * The message format is duplicated in `agent/auth.py`; if either side changes it, every
 * agent call 401s. These tests pin the format so that break shows up here instead of in
 * production.
 *
 * The stub server is started and AGENT_URL stubbed *before* the client is imported:
 * `config/env.ts` parses process.env once at import, so a later `vi.stubEnv` would not be
 * seen and every call would go to the default port instead.
 */
const SECRET = 'interop-test-secret-at-least-32-characters';

interface Captured {
  method: string;
  url: string;
  token: string;
  timestamp: string;
  contentType: string;
}

let captured: Captured | null = null;
let reply: { status: number; body: unknown } = { status: 200, body: {} };

const server: Server = createServer((req, res) => {
  captured = {
    method: req.method ?? '',
    url: req.url ?? '',
    token: String(req.headers['x-agent-token'] ?? ''),
    timestamp: String(req.headers['x-agent-timestamp'] ?? ''),
    contentType: String(req.headers['content-type'] ?? ''),
  };
  res.writeHead(reply.status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(reply.body));
});

await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address() as AddressInfo;

vi.stubEnv('NODE_ENV', 'test');
vi.stubEnv('MONGODB_URI', 'mongodb://localhost:27017/template-test');
vi.stubEnv('JWT_SECRET', 'this-is-a-thirty-two-char-secret-x');
vi.stubEnv('LOG_LEVEL', 'fatal');
vi.stubEnv('AGENT_SHARED_SECRET', SECRET);
vi.stubEnv('AGENT_URL', `http://127.0.0.1:${port}`);

const client = await import('../src/agent/client.js');

afterAll(() => {
  server.close();
});

describe('agent client signing', () => {
  it('signs POST /chat with HMAC(secret, "<ts>:POST:/chat")', async () => {
    reply = { status: 200, body: { response: 'hi', citations: [] } };
    await client.chat({ messages: [{ role: 'user', content: 'hello' }] });

    expect(captured).not.toBeNull();
    const expected = createHmac('sha256', SECRET)
      .update(`${captured!.timestamp}:POST:/chat`)
      .digest('hex');
    expect(captured!.token).toBe(expected);
    expect(captured!.url).toBe('/chat');
  });

  it('uses a current unix timestamp in seconds', async () => {
    reply = { status: 200, body: { response: 'hi', citations: [] } };
    await client.chat({ messages: [{ role: 'user', content: 'hello' }] });

    const sent = Number(captured!.timestamp);
    expect(Number.isInteger(sent)).toBe(true);
    // Seconds, not milliseconds — the agent's 300s window rejects ms outright.
    expect(Math.abs(Date.now() / 1000 - sent)).toBeLessThan(10);
  });

  it('binds the signature to the path, so /upload cannot reuse /chat', async () => {
    reply = { status: 200, body: { status: 'indexed', document_id: 'X', chunks: 1, citation: {} } };
    await client.ingest({
      buffer: Buffer.from('Ticker: AAPL\n====\nbody'),
      originalname: 'a.txt',
      mimetype: 'text/plain',
    });

    const forUpload = createHmac('sha256', SECRET)
      .update(`${captured!.timestamp}:POST:/upload`)
      .digest('hex');
    const forChat = createHmac('sha256', SECRET)
      .update(`${captured!.timestamp}:POST:/chat`)
      .digest('hex');

    expect(captured!.token).toBe(forUpload);
    expect(captured!.token).not.toBe(forChat);
  });

  it('sends multipart with a boundary on upload', async () => {
    reply = { status: 200, body: { status: 'indexed', document_id: 'X', chunks: 1, citation: {} } };
    await client.ingest({
      buffer: Buffer.from('body'),
      originalname: 'a.txt',
      mimetype: 'text/plain',
    });
    // Set by fetch itself — hardcoding the header would omit the boundary and the agent
    // would parse an empty form.
    expect(captured!.contentType).toMatch(/^multipart\/form-data; boundary=/);
  });

  it('maps an agent 401 to 502 AGENT_AUTH_FAILED, not a 401 for the user', async () => {
    reply = { status: 401, body: { detail: 'Invalid X-Agent-Token' } };
    // Mismatched secrets are an operator problem; telling the user they are unauthorised
    // would send them to re-login, which cannot possibly fix it.
    await expect(client.chat({ messages: [{ role: 'user', content: 'x' }] })).rejects.toMatchObject(
      {
        statusCode: 502,
        code: 'AGENT_AUTH_FAILED',
      },
    );
  });

  it.each([
    [400, 'Uploaded file is empty'],
    [413, 'File is larger than 25MB'],
    [422, 'Document produced no chunks'],
  ])('passes an agent %i through so the user can act on it', async (status, detail) => {
    // These are the agent rejecting the input. Rewriting them as 502 would tell the user
    // the service is broken when the fix is in their own file.
    reply = { status, body: { detail } };
    await expect(
      client.ingest({ buffer: Buffer.from('x'), originalname: 'a.txt', mimetype: 'text/plain' }),
    ).rejects.toMatchObject({ statusCode: status, code: 'AGENT_REJECTED_INPUT', message: detail });
  });

  it('maps an agent 500 to 502 — the user can do nothing about it', async () => {
    reply = { status: 500, body: { detail: 'boom' } };
    await expect(client.chat({ messages: [{ role: 'user', content: 'x' }] })).rejects.toMatchObject(
      {
        statusCode: 502,
        code: 'AGENT_ERROR',
      },
    );
  });

  it('reports an unreachable agent as 503, not 500', async () => {
    // Close the stub rather than restubbing AGENT_URL — env is already parsed.
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await expect(client.chat({ messages: [{ role: 'user', content: 'x' }] })).rejects.toMatchObject(
      {
        statusCode: 503,
        code: 'AGENT_UNAVAILABLE',
      },
    );
  });
});
