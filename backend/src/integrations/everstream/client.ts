/**
 * A dormant Everstream client. Nothing in this app constructs one.
 *
 * Turn it on by setting EVERSTREAM_BASE_URL and a token, then calling it from a route or
 * service you write yourself. Read `./INTEGRATION.md` first — in particular which host to
 * point at, and the fact that a per-user token comes from the /connect flow rather than
 * from `.env`.
 *
 * Every state-changing call goes through `../safety.ts`, which refuses writes unless
 * EVERSTREAM_ALLOW_WRITES=true and refuses anything destructive without explicit human
 * confirmation. That guard is the point of this file; don't reach around it.
 */
import { env } from '../../config/env.js';
import { requestJson } from '../http.js';
import {
  assertOperationAllowed,
  type DestructiveConfirmation,
  type SafetyPolicy,
} from '../safety.js';
import type {
  AsyncJob,
  ToolInvokeResult,
  ToolListResponse,
  ToolManifest,
  ToolResponse,
} from './types.js';

export interface EverstreamClientOptions {
  /** Defaults to EVERSTREAM_BASE_URL. No built-in default — see INTEGRATION.md on hosts. */
  baseUrl?: string;
  /**
   * The bearer token. For a per-user integration this is the token you stored from the
   * /connect callback for *that* user; EVERSTREAM_TOKEN is only for server-to-server use.
   */
  token?: string;
  /** Defaults to EVERSTREAM_ALLOW_WRITES (false). */
  allowWrites?: boolean;
  timeoutMs?: number;
}

/** Thrown when the client is built without the configuration it needs. No network involved. */
export class EverstreamNotConfiguredError extends Error {
  constructor(missing: string) {
    super(
      `Everstream is not configured: ${missing} is missing. ` +
        `This integration is optional — see backend/src/integrations/README.md.`,
    );
    this.name = 'EverstreamNotConfiguredError';
  }
}

export class EverstreamClient {
  private readonly baseUrl: string;
  private readonly token: string;
  private readonly timeoutMs: number;
  private readonly policy: SafetyPolicy;

  constructor(options: EverstreamClientOptions = {}) {
    const baseUrl = options.baseUrl ?? env.EVERSTREAM_BASE_URL;
    const token = options.token ?? env.EVERSTREAM_TOKEN;
    if (!baseUrl) throw new EverstreamNotConfiguredError('EVERSTREAM_BASE_URL');
    if (!token) throw new EverstreamNotConfiguredError('EVERSTREAM_TOKEN (or options.token)');

    this.baseUrl = baseUrl;
    this.token = token;
    this.timeoutMs = options.timeoutMs ?? env.EVERSTREAM_TIMEOUT_MS;
    this.policy = { allowWrites: options.allowWrites ?? env.EVERSTREAM_ALLOW_WRITES };
  }

  private get headers(): Record<string, string> {
    return { Authorization: `Bearer ${this.token}` };
  }

  // --- Discovery (read-only) --------------------------------------------------------

  /** Every tool this token can see. Empty means no tool access, not an error. */
  async listTools(): Promise<ToolManifest[]> {
    const body = await requestJson<ToolListResponse>(this.baseUrl, {
      system: 'everstream',
      method: 'GET',
      path: '/api/tools',
      headers: this.headers,
      timeoutMs: this.timeoutMs,
    });
    return body.tools;
  }

  async getTool(toolId: string): Promise<ToolManifest> {
    const body = await requestJson<ToolResponse>(this.baseUrl, {
      system: 'everstream',
      method: 'GET',
      path: `/api/tools/${encodeURIComponent(toolId)}`,
      headers: this.headers,
      timeoutMs: this.timeoutMs,
    });
    return body.tool;
  }

  /** OpenAPI 3.1 for every visible tool, or one module's subset. Always in sync with the deploy. */
  async getOpenApiSpec(module?: string): Promise<Record<string, unknown>> {
    const path = module
      ? `/api/tools/${encodeURIComponent(module)}/openapi.json`
      : '/api/tools/openapi.json';
    return requestJson<Record<string, unknown>>(this.baseUrl, {
      system: 'everstream',
      method: 'GET',
      path,
      headers: this.headers,
      timeoutMs: this.timeoutMs,
    });
  }

  /** The MCP-shaped manifest — what you feed an AI client's tool registry. */
  async getMcpManifest(module?: string): Promise<Record<string, unknown>> {
    const path = module
      ? `/api/tools/${encodeURIComponent(module)}/mcp.json`
      : '/api/tools/mcp.json';
    return requestJson<Record<string, unknown>>(this.baseUrl, {
      system: 'everstream',
      method: 'GET',
      path,
      headers: this.headers,
      timeoutMs: this.timeoutMs,
    });
  }

  /** Poll an async job started by a tool that runs an Everagentic journey. */
  async getJob(jobId: string): Promise<AsyncJob> {
    return requestJson<AsyncJob>(this.baseUrl, {
      system: 'everstream',
      method: 'GET',
      path: `/api/jobs/${encodeURIComponent(jobId)}`,
      headers: this.headers,
      timeoutMs: this.timeoutMs,
    });
  }

  // --- Invocation (guarded) ---------------------------------------------------------

  /**
   * Invoke one tool through the canonical envelope.
   *
   * Every tool invoke is an HTTP POST, including read-only ones, so the guard classifies by
   * **tool id**: `athlete.get_profile` reads, `modus.update_plan` writes, and anything with
   * a verb it doesn't recognise is treated as a write. Check the tool's manifest before
   * assuming which one you have.
   */
  async invokeTool<TInput, TOutput>(
    toolId: string,
    input: TInput,
    options: { confirmDestructive?: DestructiveConfirmation } = {},
  ): Promise<TOutput> {
    const path = `/api/tools/${encodeURIComponent(toolId)}/invoke`;
    assertOperationAllowed(
      {
        system: 'everstream',
        method: 'POST',
        path,
        target: toolId,
        label: `everstream tool ${toolId}`,
      },
      {
        ...this.policy,
        ...(options.confirmDestructive && { confirmDestructive: options.confirmDestructive }),
      },
      'EVERSTREAM_ALLOW_WRITES',
    );

    const body = await requestJson<ToolInvokeResult<TOutput>>(this.baseUrl, {
      system: 'everstream',
      method: 'POST',
      path,
      body: { input },
      headers: this.headers,
      timeoutMs: this.timeoutMs,
    });
    return body.output;
  }

  /**
   * Mint an athlete-scoped per-run token for an agent journey.
   *
   * Credential minting is classified destructive — a token that escapes cannot be
   * un-leaked — so this needs both EVERSTREAM_ALLOW_WRITES=true and an explicit
   * confirmation. The request body is module-specific; see the module's integration doc.
   */
  async mintPerRunToken<TBody, TResult>(
    body: TBody,
    confirmDestructive: DestructiveConfirmation,
  ): Promise<TResult> {
    const path = '/api/tokens/per-run';
    assertOperationAllowed(
      { system: 'everstream', method: 'POST', path, label: 'everstream per-run token mint' },
      { ...this.policy, confirmDestructive },
      'EVERSTREAM_ALLOW_WRITES',
    );
    return requestJson<TResult>(this.baseUrl, {
      system: 'everstream',
      method: 'POST',
      path,
      body,
      headers: this.headers,
      timeoutMs: this.timeoutMs,
    });
  }
}
