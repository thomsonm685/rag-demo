import { createHash } from 'node:crypto';
import 'dotenv/config';
import { z } from 'zod';

/** Treat empty strings (common in Docker/CI) as "not set" so optional vars stay optional. */
const emptyToUndefined = (value: unknown): unknown =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

const optionalString = z.preprocess(emptyToUndefined, z.string().min(1).optional());

/** Booleans arrive as strings; accept the usual spellings and fall back to a default. */
const optionalBoolean = (fallback: boolean) =>
  z.preprocess(
    emptyToUndefined,
    z
      .enum(['true', 'false', '1', '0'])
      .optional()
      .transform((value) => (value === undefined ? fallback : value === 'true' || value === '1')),
  );

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    PORT: z.coerce.number().int().positive().default(3000),
    MONGODB_URI: z.string().url(),
    JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
    FRONTEND_URL: z.string().url().default('http://localhost:5173'),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),

    // Where the Python agent answers. The backend proxies chat and analysis requests here
    // and never calls a model itself. Default is the agent's local dev port.
    AGENT_URL: z.preprocess(emptyToUndefined, z.string().url().default('http://localhost:8000')),
    // Shared with the agent, which rejects every unsigned call. Required in production:
    // without it the agent is reachable by anyone who can reach its port, and it holds an
    // Anthropic key. Outside production it falls back to a value derived from JWT_SECRET.
    AGENT_SHARED_SECRET: z.preprocess(
      emptyToUndefined,
      z.string().min(32, 'AGENT_SHARED_SECRET must be at least 32 characters').optional(),
    ),
    // Agent calls run an LLM over retrieved filings; they are slower than a normal request.
    AGENT_TIMEOUT_MS: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().positive().default(120000),
    ),
    // Writing a report is a different order of work from answering a question: the agent
    // pulls whole filings — hundreds of thousands of characters — and writes a document
    // over them. Two minutes is right for a chat turn and reliably too short for this,
    // which presents as "the analysis service timed out" after the tokens were spent.
    AGENT_REPORT_TIMEOUT_MS: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().positive().default(600000),
    ),

    // S3 is optional: leave AWS_S3_BUCKET unset to run without object storage.
    // Credentials may be omitted entirely — the AWS SDK then falls back to its default
    // provider chain (IAM role, ~/.aws/credentials, container/instance metadata).
    AWS_S3_BUCKET: optionalString,
    AWS_REGION: z.preprocess(emptyToUndefined, z.string().min(1).default('us-east-1')),
    AWS_ACCESS_KEY_ID: optionalString,
    AWS_SECRET_ACCESS_KEY: optionalString,
    AWS_SESSION_TOKEN: optionalString,
    // Point at any S3-compatible service: Cloudflare R2, MinIO, DigitalOcean Spaces, Backblaze.
    AWS_S3_ENDPOINT: z.preprocess(emptyToUndefined, z.string().url().optional()),
    AWS_S3_FORCE_PATH_STYLE: optionalBoolean(false),
    // CDN / CloudFront origin used to build public URLs; falls back to the bucket URL.
    AWS_S3_PUBLIC_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
    // Modern buckets have ACLs disabled (Object Ownership: bucket owner enforced), so this
    // is unset by default — setting it on such a bucket fails with AccessControlListNotSupported.
    AWS_S3_ACL: z.preprocess(
      emptyToUndefined,
      z.enum(['private', 'public-read', 'public-read-write', 'authenticated-read']).optional(),
    ),
    AWS_S3_PRESIGN_EXPIRES: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().positive().max(604800).default(900),
    ),
    AWS_S3_MAX_UPLOAD_MB: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().positive().default(100),
    ),

    // Better Auth serves /api/auth. Its signing secret falls back to JWT_SECRET so the
    // app runs with a single secret.
    BETTER_AUTH_SECRET: z.preprocess(
      emptyToUndefined,
      z.string().min(32, 'BETTER_AUTH_SECRET must be at least 32 characters').optional(),
    ),
    // Public origin of the API. Needed once the backend is not on localhost.
    BETTER_AUTH_URL: z.preprocess(emptyToUndefined, z.string().url().optional()),
    // MongoDB transactions need a replica set. Safe to enable on Atlas or any replica set;
    // leave off for a standalone mongod, which rejects transactions outright.
    BETTER_AUTH_DB_TRANSACTIONS: optionalBoolean(false),
    // Public sign-up is OFF. This is a closed demo over one firm's filing corpus, so an
    // open /sign-up/email endpoint is an open door to an account that can spend Anthropic
    // tokens. Accounts are created with `npm run seed:user`, which flips this on for the
    // life of that one process.
    AUTH_ALLOW_SIGNUP: optionalBoolean(false),
    // Minimum password length Better Auth enforces, on both sign-up and sign-in.
    //
    // Defaults to 6, not the usual 8, because the demo account's password is 7 characters
    // and an 8 here rejects it at *sign-in* — not just at sign-up — which reads as "wrong
    // password" with no hint that the length is the problem. Raise it to 8 or more before
    // this is exposed to anyone outside the demo.
    AUTH_MIN_PASSWORD_LENGTH: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().min(1).max(128).default(6),
    ),

    // Email is optional: without RESEND_API_KEY every send is logged to the console
    // instead of going out, so password reset still works on a laptop with no account.
    RESEND_API_KEY: optionalString,
    // Must be a domain verified in Resend. The default is Resend's shared testing
    // sender, which only delivers to the address on your own Resend account.
    EMAIL_FROM: z.preprocess(
      emptyToUndefined,
      z.string().min(1).default('Template <onboarding@resend.dev>'),
    ),
    EMAIL_REPLY_TO: optionalString,
    // Force console-only sending even when a key is present.
    EMAIL_DRY_RUN: optionalBoolean(false),
    // Shown in subjects, layout header and footer.
    APP_NAME: z.preprocess(emptyToUndefined, z.string().min(1).default('Template')),
    EMAIL_TIMEOUT_MS: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().positive().default(10000),
    ),
    EMAIL_MAX_ATTEMPTS: z.preprocess(
      emptyToUndefined,
      z.coerce.number().int().positive().max(10).default(3),
    ),
  })
  .superRefine((value, ctx) => {
    // An access key without its secret (or vice versa) is always a mistake. Neither is fine:
    // the SDK then uses its default credential chain.
    const hasKeyId = Boolean(value.AWS_ACCESS_KEY_ID);
    const hasSecret = Boolean(value.AWS_SECRET_ACCESS_KEY);
    if (hasKeyId !== hasSecret) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [hasKeyId ? 'AWS_SECRET_ACCESS_KEY' : 'AWS_ACCESS_KEY_ID'],
        message:
          'AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY must be set together, or both left unset to use the default AWS credential chain.',
      });
    }
  });

/**
 * Development fallbacks.
 *
 * A fresh clone should run with `npm run dev` and nothing else — needing a hand-written
 * .env before the server will even boot is friction with no safety benefit locally. In
 * production both of these stay strictly required, so nothing can ship on a default.
 */
const DEV_MONGODB_URI = 'mongodb://127.0.0.1:27017/template';

/**
 * A per-checkout development signing secret.
 *
 * Derived from the project path rather than randomised, so it is stable across restarts —
 * a random secret would invalidate every session on each `tsx watch` reload, logging you
 * out on every file save. Two different projects get different secrets, and nothing is
 * written to disk. It is not a real secret and is never used in production.
 */
function devJwtSecret(): string {
  return createHash('sha256').update(`template-dev-secret:${process.cwd()}`).digest('hex');
}

const source: NodeJS.ProcessEnv = { ...process.env };
const nodeEnv = source.NODE_ENV?.trim() || 'development';
const usingDevDefaults: string[] = [];

if (nodeEnv !== 'production') {
  if (!source.MONGODB_URI?.trim()) {
    source.MONGODB_URI = DEV_MONGODB_URI;
    usingDevDefaults.push('MONGODB_URI');
  }
  if (!source.JWT_SECRET?.trim()) {
    source.JWT_SECRET = devJwtSecret();
    usingDevDefaults.push('JWT_SECRET');
  }
}

const parsed = envSchema.safeParse(source);

if (!parsed.success) {
  const fieldErrors = parsed.error.flatten().fieldErrors;
  console.error('Invalid environment variables:', fieldErrors);
  if (nodeEnv === 'production' && ('MONGODB_URI' in fieldErrors || 'JWT_SECRET' in fieldErrors)) {
    console.error(
      '\nMONGODB_URI and JWT_SECRET have development defaults, but are required in production.\n' +
        'Set them in the environment before deploying. Generate a secret with:\n' +
        "  node -e \"console.log(require('node:crypto').randomBytes(48).toString('base64url'))\"",
    );
  }
  process.exit(1);
}

if (usingDevDefaults.length > 0) {
  // Loud on purpose: convenient locally, but you should never see this in a deployed log.
  console.warn(
    `[env] Using development defaults for ${usingDevDefaults.join(', ')}. ` +
      `Copy .env.example to .env to override. Production requires both.`,
  );
}

export const env = parsed.data;
export type Env = typeof env;

/** S3 wiring only activates when a bucket is named. */
export const isS3Enabled = Boolean(env.AWS_S3_BUCKET);

/**
 * The secret the agent verifies. Derived from JWT_SECRET outside production so a fresh
 * clone talks to a local agent with no extra setup; required explicitly in production,
 * where the two processes are deployed separately and must be configured to match.
 */
export const agentSharedSecret = (): string => {
  if (env.AGENT_SHARED_SECRET) return env.AGENT_SHARED_SECRET;
  if (env.NODE_ENV === 'production') {
    throw new Error('AGENT_SHARED_SECRET is required in production. Set it on both processes.');
  }
  return createHash('sha256').update(`agent-dev-secret:${env.JWT_SECRET}`).digest('hex');
};

/** With no API key (or EMAIL_DRY_RUN) messages are logged instead of sent. */
export const isEmailEnabled = Boolean(env.RESEND_API_KEY) && !env.EMAIL_DRY_RUN;
