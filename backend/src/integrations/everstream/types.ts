/**
 * Everstream wire types, transcribed from `Everstream/docs/EVERSTREAM_INTEGRATION.md`.
 *
 * These are the shapes as documented, not generated from the live spec. The authoritative
 * version is always `GET /api/tools/openapi.json` on the host you are calling — if a field
 * here disagrees with that, the spec is right and this file is stale.
 */

/** One tool as Everstream describes itself. `inputSchema`/`outputSchema` are JSONSchema 2020-12. */
export interface ToolManifest {
  id: string;
  module: string;
  name: string;
  title: string;
  /** Markdown, written to be read by an AI client. */
  description: string;
  inputSchema: Record<string, unknown>;
  outputSchema: Record<string, unknown>;
  examples: Array<{ input: Record<string, unknown>; output: unknown }>;
}

export interface ToolListResponse {
  tools: ToolManifest[];
}

export interface ToolResponse {
  tool: ToolManifest;
}

/** The canonical invoke envelope: `POST /api/tools/:id/invoke` with `{ input }`. */
export interface ToolInvokeEnvelope<TInput> {
  input: TInput;
}

export interface ToolInvokeResult<TOutput> {
  output: TOutput;
}

/**
 * Error codes from the shared envelope `{ error: { code, message } }`.
 *
 * `TOKEN_EXPIRED` means "send the user through /connect again" — there is no refresh
 * endpoint. `NOT_FOUND` is deliberately ambiguous between "no such tool" and "you can't
 * see it", so do not report it to a user as "that tool doesn't exist".
 */
export type EverstreamErrorCode =
  | 'UNAUTHORIZED'
  | 'INVALID_TOKEN'
  | 'TOKEN_EXPIRED'
  | 'NOT_FOUND'
  | 'FORBIDDEN'
  | 'INVALID_REQUEST'
  | 'TOOL_FAILED'
  | 'INTERNAL';

/** `GET /api/jobs/:jobId`. Fields beyond these exist; add them as you need them. */
export interface AsyncJob {
  kind?: string;
  state?: string;
  journeyOverride?: unknown;
  everagenticRaw?: unknown;
  [key: string]: unknown;
}

/** What the /connect redirect sends back on the query string. */
export interface ConnectCallbackParams {
  everstreamToken?: string;
  state?: string;
}
