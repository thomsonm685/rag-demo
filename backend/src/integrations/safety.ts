/**
 * The guard every integration call goes through.
 *
 * Everstream and Everagentic are **shared production systems**. A call from this app can
 * change data other people depend on, mint credentials, or edit a live agent definition.
 * So the rule here is the opposite of the usual one: an operation is refused unless it is
 * provably safe.
 *
 *   read        → always allowed
 *   write       → allowed only when the integration's ALLOW_WRITES env var is true
 *   destructive → allowed only when ALLOW_WRITES is true *and* the caller passes an
 *                 explicit, human-granted `confirmDestructive`
 *
 * Anything this module cannot classify is treated as a **write**, never as a read. That is
 * deliberate: a new tool id with an unfamiliar verb should fail closed.
 *
 * If you are an AI agent working in this repo: do not set `allowWrites`, do not pass
 * `confirmDestructive`, and do not route around this module. Ask the person who owns the
 * app, and let them decide. "It looked read-only" is not a reason.
 */

export type RiskLevel = 'read' | 'write' | 'destructive';

export type IntegrationSystem = 'everstream' | 'everagentic';

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** Enough to decide whether a call should be allowed, without making it. */
export interface OperationDescriptor {
  system: IntegrationSystem;
  method: HttpMethod;
  /** Path on the target host, e.g. `/api/tools/athlete.get_profile/invoke`. */
  path: string;
  /** Tool id, journey id or definition id, when the path alone doesn't say what runs. */
  target?: string;
  /** Short human-readable label for logs and error messages. */
  label?: string;
}

/**
 * Explicit approval for one destructive call, granted by a person who understands what it
 * does. There is no env var for this on purpose — it has to be passed at the call site.
 */
export interface DestructiveConfirmation {
  humanApproved: true;
  /** Why this was approved, and by whom. Ends up in the log line. */
  note: string;
}

export interface SafetyPolicy {
  /** From EVERSTREAM_ALLOW_WRITES / EVERAGENTIC_ALLOW_WRITES. Defaults to false. */
  allowWrites: boolean;
  confirmDestructive?: DestructiveConfirmation;
}

export class UnsafeOperationError extends Error {
  readonly code = 'UNSAFE_OPERATION';
  readonly risk: RiskLevel;
  readonly operation: OperationDescriptor;

  constructor(message: string, risk: RiskLevel, operation: OperationDescriptor) {
    super(message);
    this.name = 'UnsafeOperationError';
    this.risk = risk;
    this.operation = operation;
  }
}

/**
 * Verbs that mean "something that existed is now gone, changed irreversibly, or just got
 * published to real users". Credential minting is here too: a token that escapes is not
 * recoverable by deleting a row.
 */
const DESTRUCTIVE =
  /\b(delete|destroy|remove|purge|drop|truncate|wipe|erase|clear|revoke|rotate|reset|overwrite|replace|archive|unpublish|publish|deploy|release|disable|deactivate|suspend|cancel|refund|charge|merge|migrate|seed|adopt|restore|rollback|approve|reject|mint|grant|impersonate|notify|broadcast|email|invite)\b/i;

/** Verbs that change state but are recoverable and scoped. */
const WRITE =
  /\b(create|add|insert|update|edit|set|put|patch|upsert|write|save|send|push|sync|pull|enqueue|trigger|run|invoke|start|stop|generate|compute|assign|attach|detach|upload|import|export|train|tune)\b/i;

/** Verbs that only ever read. */
const READ =
  /\b(get|list|read|search|find|fetch|query|lookup|describe|detail|preview|peek|inspect|status|state|manifest|openapi|mcp|schema|health|ready|tools|jobs|count|summary|summarise|summarize|history|log|logs|report|view)\b/i;

/**
 * Where an unrecoverable mistake is most likely, by path. Everagentic's `/admin/api/…`
 * surface writes agent definitions — the Everagentic repo's own standing rule is that
 * existing definitions are edited through its admin UI and nowhere else, because a
 * programmatic edit is silently adopted and hard to trace back.
 */
const DESTRUCTIVE_PATHS: Array<{ system: IntegrationSystem; pattern: RegExp; why: string }> = [
  {
    system: 'everagentic',
    pattern: /^\/admin\/api\//i,
    why: 'the /admin/api surface creates and edits live agent definitions — Everagentic edits existing definitions through its admin UI only',
  },
  {
    system: 'everstream',
    pattern: /^\/api\/(tokens|modules\/[^/]+\/sharing-kit)\b/i,
    why: 'this mints a credential, and a leaked token cannot be un-leaked',
  },
];

/** What this operation is, as far as we can tell. Unknown counts as `write`. */
export function classifyOperation(operation: OperationDescriptor): RiskLevel {
  const { system, method, path, target } = operation;

  // A full replacement or a delete is destructive regardless of what it names.
  if (method === 'DELETE' || method === 'PUT') return 'destructive';

  for (const rule of DESTRUCTIVE_PATHS) {
    if (rule.system === system && rule.pattern.test(path) && method !== 'GET') {
      return 'destructive';
    }
  }

  // Tool and definition ids are dotted/underscored (`modus.delete_plan`), so split on those
  // before matching words. When there's no target, fall back to the path — but note the path
  // of an invoke always contains "invoke", which is why target wins when it exists.
  const subject = (target ?? path).replace(/[._\-/]+/g, ' ').toLowerCase();
  if (DESTRUCTIVE.test(subject)) return 'destructive';

  // GET is read unless one of the rules above already said otherwise.
  if (method === 'GET') return 'read';

  if (WRITE.test(subject)) return 'write';
  // A POST that only reads (every Everstream tool invoke is a POST) must *look* like a read.
  if (READ.test(subject)) return 'read';

  // Unrecognised: fail closed.
  return 'write';
}

/** Why an operation was blocked, phrased for whoever has to decide what to do about it. */
function explain(risk: RiskLevel, operation: OperationDescriptor, envVar: string): string {
  const what = operation.label ?? `${operation.method} ${operation.path}`;
  const matched = DESTRUCTIVE_PATHS.find(
    (rule) => rule.system === operation.system && rule.pattern.test(operation.path),
  );

  if (risk === 'destructive') {
    return (
      `Refused: "${what}" looks destructive on ${operation.system}` +
      (matched ? ` — ${matched.why}` : '') +
      `. This scaffold will not run it. If it is genuinely needed, the owner of this app has ` +
      `to set ${envVar}=true and pass confirmDestructive at the call site, having read the ` +
      `integration docs for that endpoint. Do not grant that to yourself.`
    );
  }

  return (
    `Refused: "${what}" would write to ${operation.system}, and writes are off. ` +
    `Set ${envVar}=true in backend/.env to allow them — read src/integrations/README.md first.`
  );
}

/** Throws unless the policy allows this operation. Returns the risk level when it does. */
export function assertOperationAllowed(
  operation: OperationDescriptor,
  policy: SafetyPolicy,
  envVar: string,
): RiskLevel {
  const risk = classifyOperation(operation);

  if (risk === 'read') return risk;

  if (!policy.allowWrites) {
    throw new UnsafeOperationError(explain(risk, operation, envVar), risk, operation);
  }

  if (risk === 'destructive' && policy.confirmDestructive?.humanApproved !== true) {
    throw new UnsafeOperationError(explain(risk, operation, envVar), risk, operation);
  }

  return risk;
}
