/**
 * "Sign in with Everstream" — the two pure functions the redirect flow needs.
 *
 * The flow, from `Everstream/docs/EVERSTREAM_INTEGRATION.md`:
 *
 *   1. You redirect the user to `<base>/connect?redirect_uri=…&state=…`
 *   2. They sign into Everstream if they aren't already
 *   3. Everstream 302s back to `{redirect_uri}?everstreamToken=<jwt>&state=<state>`
 *   4. You verify `state`, then store the token against that user's record
 *
 * Two things that will bite you:
 *
 * - **`redirect_uri`'s host must be on Everstream's approved-return-hosts allow-list.**
 *   Someone at Everstream has to add it. Until then the page refuses to mint a token, and
 *   it fails at *their* end, so there is nothing to debug here.
 * - **There is no refresh.** The token is a 30-day JWT; on `TOKEN_EXPIRED` you send the
 *   user through `/connect` again, which is silent if they still have a session.
 *
 * Nothing here is mounted. `routes.example.ts` shows the two routes you'd write.
 */
import { randomBytes } from 'node:crypto';
import { env } from '../../config/env.js';
import type { ConnectCallbackParams } from './types.js';

/** An opaque CSRF value to store in the session and compare on the way back. */
export function createConnectState(): string {
  return randomBytes(32).toString('base64url');
}

export interface ConnectUrlOptions {
  /** Defaults to EVERSTREAM_BASE_URL. */
  baseUrl?: string;
  /** Defaults to EVERSTREAM_REDIRECT_URI. Absolute, and allow-listed at Everstream. */
  redirectUri?: string;
  state: string;
}

/** The URL to send the user to. Builds a string only — no request is made. */
export function buildConnectUrl(options: ConnectUrlOptions): string {
  const baseUrl = options.baseUrl ?? env.EVERSTREAM_BASE_URL;
  const redirectUri = options.redirectUri ?? env.EVERSTREAM_REDIRECT_URI;
  if (!baseUrl) throw new Error('EVERSTREAM_BASE_URL is not set');
  if (!redirectUri) throw new Error('EVERSTREAM_REDIRECT_URI is not set');

  const url = new URL('/connect', baseUrl);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('state', options.state);
  return url.toString();
}

export type ConnectResult =
  | { ok: true; token: string }
  | { ok: false; reason: 'missing-token' | 'state-mismatch' };

/**
 * Validate a callback. Compares `state` against what you stored, and never logs the token.
 *
 * A mismatch means the response didn't originate from your redirect — treat it as an
 * attack, not a glitch: discard it, don't retry it.
 */
export function readConnectCallback(
  query: ConnectCallbackParams,
  expectedState: string,
): ConnectResult {
  if (!query.everstreamToken) return { ok: false, reason: 'missing-token' };
  if (!query.state || query.state !== expectedState) return { ok: false, reason: 'state-mismatch' };
  return { ok: true, token: query.everstreamToken };
}
