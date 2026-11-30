/**
 * Everagentic wire types, transcribed from `Everagentic/agents/BACKEND_INTEGRATION.md`.
 *
 * Two separate APIs live on that host:
 *
 *   /api/…        invoke agents, routers, models and journeys     → X-API-Key (invoke key)
 *   /admin/api/…  create and edit definitions                     → X-API-Key (admin key)
 *
 * This scaffold models the invoke side. The admin side is deliberately not implemented —
 * see `./INTEGRATION.md`.
 */

/** What you can invoke. A router picks an agent for you; an agent is a direct hit. */
export type DefinitionKind = 'router' | 'agent' | 'model';

export interface InvokeRequest {
  /** Required, non-empty. An empty message is a 422. */
  message: string;
  /** Echoed into the trace. Handy for tying a run back to one of your users. */
  metadata?: Record<string, unknown>;
  /** Skip the finalizer model and get the unstyled draft. */
  skip_finalizer?: boolean;
}

/** Per-agent call and token counts for one request — enough to bill or spot a loop. */
export interface InvokeTrace {
  agents: Record<
    string,
    {
      model_calls?: number;
      tool_calls?: number;
      tokens?: { input?: number; output?: number; total?: number };
    }
  >;
  errors: unknown[];
}

export interface InvokeResponse {
  response: string;
  scope: string;
  kind: DefinitionKind | string;
  id: string;
  /** Null unless the call passed a chat id. */
  chat_id: string | null;
  request_id: string;
  trace?: InvokeTrace;
}

/** `GET /api` — every workspace on the server. Authenticated: ids are customer names. */
export interface WorkspaceSummary {
  id: string;
  name: string;
  type: string;
  routers: unknown;
  agents: unknown;
  models: unknown;
  loadable: unknown;
}

export interface WorkspaceListResponse {
  workspaces: WorkspaceSummary[];
}

/**
 * `GET /api/{scope}` — the runtime manifest: what this workspace *exposes*. Use it to build
 * a chooser or an MCP tool list. (The editable definition tree is the admin route, which
 * this scaffold does not call.)
 */
export interface WorkspaceManifest {
  [key: string]: unknown;
}

/**
 * Error bodies are `{ "detail": "..." }` with no code. Statuses worth handling:
 *
 *   401 wrong/missing X-API-Key · 404 no such definition · 409 definition disabled
 *   422 malformed body · 502 the run failed (retryable) · 503 a model is misconfigured
 *   504 exceeded the server's request timeout (retryable)
 *
 * 503's detail names environment variables — show the user something generic instead.
 */
export interface EveragenticErrorBody {
  detail: string;
}
