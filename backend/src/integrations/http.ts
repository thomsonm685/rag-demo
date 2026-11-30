/**
 * The HTTP plumbing both integrations share: one JSON request, a timeout, and error
 * envelopes mapped to a single error type.
 *
 * Nothing here runs on import, and nothing retries. A retry against a system that may
 * have already applied a write is its own kind of damage — if you add one, make it read-only.
 */
import { logger } from '../config/logger.js';
import type { HttpMethod, IntegrationSystem } from './safety.js';

export interface JsonRequest {
  method: HttpMethod;
  /** Path including leading slash, e.g. `/api/tools`. */
  path: string;
  body?: unknown;
  headers?: Record<string, string>;
  timeoutMs: number;
  /** Labels the log line and the error — never a credential. */
  system: IntegrationSystem;
}

export class IntegrationHttpError extends Error {
  readonly system: IntegrationSystem;
  readonly status: number;
  /** `error.code` from Everstream, when present. Everagentic returns `detail` and no code. */
  readonly remoteCode: string | undefined;
  readonly body: unknown;

  constructor(options: {
    message: string;
    system: IntegrationSystem;
    status: number;
    remoteCode?: string;
    body: unknown;
  }) {
    super(options.message);
    this.name = 'IntegrationHttpError';
    this.system = options.system;
    this.status = options.status;
    this.remoteCode = options.remoteCode;
    this.body = options.body;
  }
}

/** Both platforms' error shapes: `{error:{code,message}}` (Everstream) and `{detail}` (Everagentic). */
function describeError(status: number, body: unknown): { message: string; remoteCode?: string } {
  if (body && typeof body === 'object') {
    const envelope = body as { error?: { code?: string; message?: string }; detail?: string };
    if (envelope.error?.message) {
      return {
        message: envelope.error.message,
        ...(envelope.error.code ? { remoteCode: envelope.error.code } : {}),
      };
    }
    if (typeof envelope.detail === 'string') return { message: envelope.detail };
  }
  return { message: `HTTP ${status}` };
}

/**
 * One request, parsed as JSON. Throws `IntegrationHttpError` on any non-2xx so a caller
 * never has to remember to check `res.ok`.
 */
export async function requestJson<T>(baseUrl: string, request: JsonRequest): Promise<T> {
  const url = `${baseUrl.replace(/\/+$/, '')}${request.path}`;
  const started = Date.now();

  let response: Response;
  try {
    response = await fetch(url, {
      method: request.method,
      headers: {
        Accept: 'application/json',
        ...(request.body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...request.headers,
      },
      ...(request.body === undefined ? {} : { body: JSON.stringify(request.body) }),
      signal: AbortSignal.timeout(request.timeoutMs),
    });
  } catch (err) {
    // Timeouts and DNS/connection failures land here, never as a status code.
    throw new IntegrationHttpError({
      message: err instanceof Error ? err.message : 'Request failed',
      system: request.system,
      status: 0,
      body: undefined,
    });
  }

  const text = await response.text();
  let parsed: unknown;
  try {
    parsed = text ? JSON.parse(text) : undefined;
  } catch {
    parsed = text;
  }

  logger.debug(
    {
      system: request.system,
      method: request.method,
      path: request.path,
      status: response.status,
      ms: Date.now() - started,
    },
    'Integration request',
  );

  if (!response.ok) {
    const { message, remoteCode } = describeError(response.status, parsed);
    throw new IntegrationHttpError({
      message,
      system: request.system,
      status: response.status,
      ...(remoteCode ? { remoteCode } : {}),
      body: parsed,
    });
  }

  return parsed as T;
}
