/**
 * A dormant Everagentic client. Nothing in this app constructs one.
 *
 * Everagentic runs agents, routers, models and journeys from definitions held on a live
 * server. This client covers the **invoke** API only, and treats every run as a write,
 * because a run can call tools that change data in other systems.
 *
 * Before using it, read `./INTEGRATION.md` and at minimum
 * `Everagentic/agents/BACKEND_INTEGRATION.md`. Journey request/response shapes are their
 * own document (`agents/JOURNEYS.md`) and are **not** modelled here — that is one of the
 * calls you are expected to adjust.
 */
import { env } from '../../config/env.js';
import { requestJson } from '../http.js';
import {
  assertOperationAllowed,
  type DestructiveConfirmation,
  type SafetyPolicy,
} from '../safety.js';
import type {
  DefinitionKind,
  InvokeRequest,
  InvokeResponse,
  WorkspaceListResponse,
  WorkspaceManifest,
  WorkspaceSummary,
} from './types.js';

export interface EveragenticClientOptions {
  /** Defaults to EVERAGENTIC_BASE_URL. */
  baseUrl?: string;
  /** The invoke key. Defaults to EVERAGENTIC_API_KEY. */
  apiKey?: string;
  /** Workspace id. Defaults to EVERAGENTIC_SCOPE; most calls need one. */
  scope?: string;
  /** Defaults to EVERAGENTIC_ALLOW_WRITES (false). */
  allowWrites?: boolean;
  timeoutMs?: number;
}

export class EveragenticNotConfiguredError extends Error {
  constructor(missing: string) {
    super(
      `Everagentic is not configured: ${missing} is missing. ` +
        `This integration is optional — see backend/src/integrations/README.md.`,
    );
    this.name = 'EveragenticNotConfiguredError';
  }
}

export interface InvokeOptions {
  /**
   * Makes the call a turn in a conversation (`?chat=<id>`). This changes behaviour, not
   * just storage: without it the server guarantees the reply never ends in a question.
   * Pick unguessable ids — anyone who can call your backend with a known chat id resumes
   * that conversation.
   */
  chatId?: string;
  /** The end user's Everstream bearer token, for agents that read Everstream per user. */
  everstreamToken?: string;
  /** Echoed back by the server, so one id spans their logs and yours. */
  requestId?: string;
  metadata?: Record<string, unknown>;
  skipFinalizer?: boolean;
  confirmDestructive?: DestructiveConfirmation;
}

export class EveragenticClient {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly defaultScope: string | undefined;
  private readonly timeoutMs: number;
  private readonly policy: SafetyPolicy;

  constructor(options: EveragenticClientOptions = {}) {
    const baseUrl = options.baseUrl ?? env.EVERAGENTIC_BASE_URL;
    const apiKey = options.apiKey ?? env.EVERAGENTIC_API_KEY;
    if (!baseUrl) throw new EveragenticNotConfiguredError('EVERAGENTIC_BASE_URL');
    if (!apiKey) throw new EveragenticNotConfiguredError('EVERAGENTIC_API_KEY');

    this.baseUrl = baseUrl;
    this.apiKey = apiKey;
    this.defaultScope = options.scope ?? env.EVERAGENTIC_SCOPE;
    this.timeoutMs = options.timeoutMs ?? env.EVERAGENTIC_TIMEOUT_MS;
    this.policy = { allowWrites: options.allowWrites ?? env.EVERAGENTIC_ALLOW_WRITES };
  }

  private headers(extra: Record<string, string | undefined> = {}): Record<string, string> {
    const headers: Record<string, string> = { 'X-API-Key': this.apiKey };
    for (const [key, value] of Object.entries(extra)) {
      if (value !== undefined) headers[key] = value;
    }
    return headers;
  }

  private requireScope(scope?: string): string {
    const resolved = scope ?? this.defaultScope;
    if (!resolved) throw new EveragenticNotConfiguredError('EVERAGENTIC_SCOPE (or options.scope)');
    return resolved;
  }

  // --- Reads ------------------------------------------------------------------------

  /** Liveness. Touches no disk or database on their side. */
  async health(): Promise<unknown> {
    return requestJson<unknown>(this.baseUrl, {
      system: 'everagentic',
      method: 'GET',
      path: '/health',
      timeoutMs: this.timeoutMs,
    });
  }

  /** Configured model, workspace count, chat backend, auth on/off. */
  async status(): Promise<unknown> {
    return requestJson<unknown>(this.baseUrl, {
      system: 'everagentic',
      method: 'GET',
      path: '/status',
      headers: this.headers(),
      timeoutMs: this.timeoutMs,
    });
  }

  async listWorkspaces(): Promise<WorkspaceSummary[]> {
    const body = await requestJson<WorkspaceListResponse>(this.baseUrl, {
      system: 'everagentic',
      method: 'GET',
      path: '/api',
      headers: this.headers(),
      timeoutMs: this.timeoutMs,
    });
    return body.workspaces;
  }

  /** The runtime manifest for one workspace — what it exposes, not its editable tree. */
  async getWorkspaceManifest(scope?: string): Promise<WorkspaceManifest> {
    const resolved = this.requireScope(scope);
    return requestJson<WorkspaceManifest>(this.baseUrl, {
      system: 'everagentic',
      method: 'GET',
      path: `/api/${encodeURIComponent(resolved)}`,
      headers: this.headers(),
      timeoutMs: this.timeoutMs,
    });
  }

  // --- Runs (guarded) ---------------------------------------------------------------

  /**
   * Invoke a router, agent or model.
   *
   * Classified as a write even though it reads like a chat call: an agent can use tools,
   * and those tools can change data elsewhere. With EVERAGENTIC_ALLOW_WRITES unset this
   * throws instead of running — which is the correct default for an app that was scaffolded
   * rather than deliberately integrated.
   */
  async invoke(
    kind: DefinitionKind,
    id: string,
    message: string,
    options: InvokeOptions = {},
  ): Promise<InvokeResponse> {
    const scope = this.requireScope();
    const query = options.chatId ? `?chat=${encodeURIComponent(options.chatId)}` : '';
    const path = `/api/${encodeURIComponent(scope)}/${kind}/${encodeURIComponent(id)}${query}`;

    assertOperationAllowed(
      {
        system: 'everagentic',
        method: 'POST',
        path,
        target: `${kind}:${id}`,
        label: `everagentic ${kind} ${id}`,
      },
      {
        ...this.policy,
        ...(options.confirmDestructive && { confirmDestructive: options.confirmDestructive }),
      },
      'EVERAGENTIC_ALLOW_WRITES',
    );

    const body: InvokeRequest = {
      message,
      ...(options.metadata && { metadata: options.metadata }),
      ...(options.skipFinalizer !== undefined && { skip_finalizer: options.skipFinalizer }),
    };

    return requestJson<InvokeResponse>(this.baseUrl, {
      system: 'everagentic',
      method: 'POST',
      path,
      body,
      headers: this.headers({
        'X-Everstream-Token': options.everstreamToken,
        'x-request-id': options.requestId,
      }),
      timeoutMs: this.timeoutMs,
    });
  }

  /**
   * Run a journey — a fixed set of steps across several agents and models.
   *
   * **Adjust this before using it.** The request and response shapes are journey-specific
   * and documented separately in `Everagentic/agents/JOURNEYS.md`; `TRequest`/`TResponse`
   * are left open rather than guessed at here. A journey can also write to Everstream, so
   * it is guarded the same way as any other run.
   */
  async runJourney<TRequest, TResponse>(
    journeyId: string,
    request: TRequest,
    options: InvokeOptions = {},
  ): Promise<TResponse> {
    const scope = this.requireScope();
    const path = `/api/${encodeURIComponent(scope)}/journey/${encodeURIComponent(journeyId)}`;

    assertOperationAllowed(
      {
        system: 'everagentic',
        method: 'POST',
        path,
        target: `journey:${journeyId}`,
        label: `everagentic journey ${journeyId}`,
      },
      {
        ...this.policy,
        ...(options.confirmDestructive && { confirmDestructive: options.confirmDestructive }),
      },
      'EVERAGENTIC_ALLOW_WRITES',
    );

    return requestJson<TResponse>(this.baseUrl, {
      system: 'everagentic',
      method: 'POST',
      path,
      body: request,
      headers: this.headers({
        'X-Everstream-Token': options.everstreamToken,
        'x-request-id': options.requestId,
      }),
      timeoutMs: this.timeoutMs,
    });
  }

  /**
   * Streaming is not implemented here.
   *
   * Every invoke route has a `/stream` twin returning server-sent events, with the same
   * body and headers. Implementing it means consuming an SSE body and handling partial
   * events — write it against their event table in `BACKEND_INTEGRATION.md` §3.5 rather
   * than from a guess.
   */
  stream(): never {
    throw new Error(
      'Everagentic streaming is not implemented in this scaffold. ' +
        'See agents/BACKEND_INTEGRATION.md §3.5 and implement it against the documented event list.',
    );
  }
}

/**
 * The admin API — definitions — is intentionally absent.
 *
 * `/admin/api/…` creates and edits the agent definitions that are *live* for everyone using
 * that workspace, and Everagentic's own standing rule is that an existing definition is
 * edited through its admin UI, never programmatically: a repo-side or API-side edit is
 * adopted silently and is hard to trace afterwards. An app built from this template has no
 * business holding that key.
 *
 * If you genuinely need it: read `Everagentic/CLAUDE.md` and
 * `agents/BACKEND_INTEGRATION.md` §5, get the owner's explicit agreement, and write the
 * calls yourself in your own module — so the decision is visible in your code review
 * rather than inherited from a scaffold.
 */
export function everagenticAdminApi(): never {
  throw new Error(
    'The Everagentic admin API is not exposed by this scaffold on purpose: it edits live agent ' +
      'definitions. See backend/src/integrations/everagentic/INTEGRATION.md.',
  );
}
