/**
 * The only place the backend talks to the Python agent.
 *
 * Every call is signed with a secret both processes hold:
 *
 *   X-Agent-Timestamp: 1765824000
 *   X-Agent-Token:     hmac_sha256(secret, "<timestamp>:<METHOD>:<path>")
 *
 * Binding the signature to a timestamp and the path means a captured header expires in
 * five minutes and cannot be replayed against a different route. See `agent/auth.py` for
 * the verifying half — the message format has to match exactly.
 */
import { createHmac } from 'node:crypto';
import { agentSharedSecret, env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { AppError } from '../middleware/errorHandler.js';

export interface Citation {
  document_id?: string | null;
  company?: string | null;
  ticker?: string | null;
  form?: string | null;
  filing_date?: string | null;
  quarter?: string | null;
  cik?: string | null;
  url?: string | null;
  chunk_index?: number | null;
  score?: number | null;
  snippet?: string | null;
}

export interface ChatReply {
  response: string;
  citations: Citation[];
  thread_id?: string | null;
}

export interface IngestReply {
  status: string;
  document_id: string;
  chunks: number;
  citation: Record<string, string | undefined>;
}

function signature(method: string, path: string): Record<string, string> {
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const token = createHmac('sha256', agentSharedSecret())
    .update(`${timestamp}:${method.toUpperCase()}:${path}`)
    .digest('hex');
  return { 'X-Agent-Timestamp': timestamp, 'X-Agent-Token': token };
}

type FetchInit = NonNullable<Parameters<typeof fetch>[1]>;

/**
 * One signed request to the agent.
 *
 * An unreachable agent is a 503, not a 500: nothing is wrong with this server, and the
 * distinction is what tells the frontend to offer a retry rather than report a bug.
 */
async function call<T>(
  path: string,
  init: {
    method: string;
    body?: FetchInit['body'];
    headers?: FetchInit['headers'];
    /** Overrides AGENT_TIMEOUT_MS for calls that are legitimately much slower. */
    timeoutMs?: number;
  },
): Promise<T> {
  const url = `${env.AGENT_URL}${path}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), init.timeoutMs ?? env.AGENT_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(url, {
      method: init.method,
      body: init.body,
      headers: { ...init.headers, ...signature(init.method, path) },
      signal: controller.signal,
    });
  } catch (err) {
    const aborted = err instanceof Error && err.name === 'AbortError';
    logger.error({ err, url }, aborted ? 'Agent request timed out' : 'Agent unreachable');
    throw new AppError(
      aborted ? 'The analysis service timed out.' : 'The analysis service is unavailable.',
      503,
      aborted ? 'AGENT_TIMEOUT' : 'AGENT_UNAVAILABLE',
    );
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    // FastAPI puts the reason in `detail`; fall back to the status text.
    const body = (await response.json().catch(() => null)) as { detail?: string } | null;
    const detail = body?.detail ?? response.statusText;
    logger.error({ status: response.status, detail, url }, 'Agent returned an error');

    // 401 here means the two secrets disagree — an operator problem, not a user one.
    if (response.status === 401) {
      throw new AppError('The analysis service rejected this server.', 502, 'AGENT_AUTH_FAILED');
    }

    // The agent rejecting the *input* (empty file, too large, unparseable) is the caller's
    // problem and passes through unchanged. Anything else is the agent itself failing,
    // which is a 502 — reporting that as a 4xx would tell the user to fix their input when
    // nothing they can do would help.
    const passThrough = new Set([400, 413, 422]);
    throw new AppError(
      detail,
      passThrough.has(response.status) ? response.status : 502,
      passThrough.has(response.status) ? 'AGENT_REJECTED_INPUT' : 'AGENT_ERROR',
    );
  }

  return (await response.json()) as T;
}

/**
 * The streaming twin of `chat()`. Returns the live response instead of a parsed body.
 *
 * `call<T>()` cannot be reused: it ends at `response.json()`, which waits for the last
 * byte — exactly what streaming exists to avoid. What differs here is only the ending, so
 * the signing, the URL and the error mapping stay identical by construction.
 *
 * The caller owns the returned `abort`. Without it, a reader that walks away leaves the
 * agent generating tokens nobody will read, and paying for them.
 */
export async function chatStream(payload: {
  messages: { role: string; content: string }[];
  thread_id?: string;
  depth?: 'brief' | 'standard' | 'deep';
  references?: number;
}): Promise<{ body: ReadableStream<Uint8Array>; abort: () => void }> {
  const path = '/chat/stream';
  const controller = new AbortController();

  let response: Response;
  try {
    response = await fetch(`${env.AGENT_URL}${path}`, {
      method: 'POST',
      body: JSON.stringify(payload),
      headers: { 'content-type': 'application/json', ...signature('POST', path) },
      signal: controller.signal,
    });
  } catch (err) {
    logger.error({ err }, 'Agent unreachable for streaming chat');
    throw new AppError('The analysis service is unavailable.', 503, 'AGENT_UNAVAILABLE');
  }

  // Failures here arrive before any frame, so they can still be a real status code. Once
  // the body starts, the only way to report anything is an in-band event.
  if (!response.ok || !response.body) {
    const detail = await response
      .json()
      .then((body) => (body as { detail?: string })?.detail)
      .catch(() => null);
    const passThrough = new Set([400, 413, 422]);
    throw new AppError(
      detail ?? 'The analysis service rejected the request.',
      passThrough.has(response.status) ? response.status : 502,
      passThrough.has(response.status) ? 'AGENT_REJECTED_INPUT' : 'AGENT_ERROR',
    );
  }

  return { body: response.body, abort: () => controller.abort() };
}

export function report(payload: {
  message?: string;
  messages?: { role: string; content: string }[];
  document_ids?: string[];
  depth?: 'brief' | 'standard' | 'deep';
}): Promise<{ html: string }> {
  return call<{ html: string }>('/report', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
    timeoutMs: env.AGENT_REPORT_TIMEOUT_MS,
  });
}

export function chat(payload: {
  messages: { role: string; content: string }[];
  thread_id?: string;
  depth?: 'brief' | 'standard' | 'deep';
  references?: number;
}): Promise<ChatReply> {
  return call<ChatReply>('/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function ingest(file: {
  buffer: Buffer;
  originalname: string;
  mimetype: string;
}): Promise<IngestReply> {
  const form = new FormData();
  // Buffer -> Blob: undici's FormData will not accept a Node Buffer directly.
  form.append(
    'file',
    new Blob([new Uint8Array(file.buffer)], { type: file.mimetype }),
    file.originalname,
  );
  // No content-type header — fetch sets the multipart boundary itself.
  return call<IngestReply>('/upload', { method: 'POST', body: form });
}

/** Liveness, for the readiness check. Unsigned on the agent side. */
export async function ping(): Promise<boolean> {
  try {
    const response = await fetch(`${env.AGENT_URL}/health`, {
      signal: AbortSignal.timeout(3000),
    });
    return response.ok;
  } catch {
    return false;
  }
}
