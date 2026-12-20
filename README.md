# Agentic RAG — SEC filings

Retrieval-augmented question answering over public SEC filings, with citations returned
alongside every answer.

Three processes:

| Directory   | Language          | Responsibility                                                                      |
| ----------- | ----------------- | ----------------------------------------------------------------------------------- |
| `agent/`    | Python            | LangChain harness, OpenAI **or** Anthropic, embeddings, S3 Vector Bucket, LangSmith |
| `backend/`  | Node 20+ / TS     | Express 5 + MongoDB: auth, document metadata, uploads, chat history, proxying       |
| `frontend/` | React 19 + Vite 6 | `/chat`, `/filings`, `/reports`, `/share/:id`, `/account`, `/login`                 |

`backend/` and `frontend/` are two independent npm projects — separate `package.json`,
separate lockfile, separate `node_modules`, separate CI job. The repo root holds only
shared tooling (Husky, lint-staged, Prettier). There is no workspace linking; never add
one app as a dependency of the other.

**Every LLM call belongs in `agent/`.** The Node backend is not an AI client — it holds no
model SDK and no API key. Keeping that boundary is what makes LangSmith a complete trace of
the system rather than half of it.

## Documentation

| File                                 | For                                             |
| ------------------------------------ | ----------------------------------------------- |
| [`ARCHITECTURE.md`](ARCHITECTURE.md) | Claude, or an engineer about to write code here |
| `README.md` (this file)              | Setup, scripts, API surface, env vars           |

**Read `ARCHITECTURE.md` before writing any backend code.** It documents the things that
silently break — notably that backend relative imports must end in `.js`, and that every
API response goes through the `successResponse` / `errorResponse` envelope.

## Prerequisites

- Node.js 20+ and npm 10+
- Python (see `agent/.python-version`) — `agent/` uses `uv`
- You do **not** need to install MongoDB. `npm run dev` in `backend/` starts it for you
  (see [Local database](#local-database-no-install-required)).

## First-time setup

```bash
# Shared tooling + git hooks at the repo root
npm install

# Each app
cd backend && npm install
cd ../frontend && npm install

# Optional: only to override the development defaults
# cp backend/.env.example backend/.env
```

## Day-to-day

All three services, one terminal:

```bash
npm run dev          # from the repo root
```

| Service  | URL                   |
| -------- | --------------------- |
| Frontend | http://localhost:5173 |
| Backend  | http://localhost:3000 |
| Agent    | http://localhost:8000 |

Ctrl-C stops all three. MongoDB is left running on purpose — `cd backend && npm run db:stop`
to bring it down.

`scripts/dev.sh` does three things before starting anything, each of which is a failure that
is otherwise silent:

1. **Derives the agent secret.** Outside production the backend derives its shared secret
   from `JWT_SECRET`, which the agent cannot know — so it would reject every call with a
   401 and `/api/chat` would 502 with nothing obviously wrong in either log. The script asks
   the backend's own config module for the value and exports it to the agent, rather than
   duplicating the derivation. An explicit `AGENT_SHARED_SECRET` always wins.
2. **Unsets `HF_HUB_OFFLINE` / `HF_DATASETS_OFFLINE`** for the child processes. When set,
   the embedding model cannot download and the ingest fails with a misleading
   "couldn't connect to huggingface.co".
3. **Checks the three ports are free**, and refuses to start if not. This one matters more
   than it sounds: another clone of this template on `:3000` serves `/health` and the
   identical `{ success: false, error: { code: "NOT_FOUND" } }` envelope, so every probe
   looks like a working backend that is merely missing your new routes.

Ports can be moved when something else owns them:

```bash
PORT=3101 AGENT_PORT=8101 npm run dev
```

To run one service on its own:

```bash
cd backend  && npm run dev     # starts MongoDB first, then tsx watch
cd frontend && npm run dev     # Vite, proxies /api to the backend
cd agent    && uv run uvicorn main:app --reload --port 8000
```

Frontend at <http://localhost:5173>; backend at <http://localhost:3000>. The Vite dev
server proxies `/api/*` to the backend, so the browser only ever talks to one origin.

`npm run dev` runs `scripts/ensure-db.ts` before the server: if `MONGODB_URI` points at a
local host it probes the port and, if nothing is listening, starts MongoDB in the background
and waits until it answers. No third terminal, no ordering to get right, no `ECONNREFUSED`
on a fresh clone or after a reboot. The database keeps running after you stop the dev
server — `npm run db:stop` to bring it down, `npm run db:status` to see what's up. Use
`npm run dev:no-db` if you manage it yourself.

## Scripts

### Backend (`cd backend`)

| Command               | What it does                                         |
| --------------------- | ---------------------------------------------------- |
| `npm run dev`         | Start MongoDB, then Express with `tsx watch`         |
| `npm run dev:no-db`   | Start Express only — don't touch the database        |
| `npm run db`          | Start a local MongoDB in the foreground (no install) |
| `npm run db:status`   | What the app will connect to, and whether it's up    |
| `npm run db:stop`     | Stop the local MongoDB this project started          |
| `npm run db:reset`    | Stop it and delete the local database data           |
| `npm run email:check` | Verify the Resend key and sending domain             |
| `npm run build`       | Emit JS to `dist/`                                   |
| `npm start`           | Run the compiled output (used by Docker)             |
| `npm run lint`        | ESLint                                               |
| `npm run typecheck`   | `tsc --noEmit`                                       |
| `npm test`            | Vitest — unit, route and database integration        |

### Frontend (`cd frontend`)

| Command             | What it does                  |
| ------------------- | ----------------------------- |
| `npm run dev`       | Vite dev server with HMR      |
| `npm run build`     | Typecheck + production bundle |
| `npm run preview`   | Serve the production bundle   |
| `npm run lint`      | ESLint                        |
| `npm run typecheck` | `tsc -b --noEmit`             |
| `npm test`          | Vitest                        |

### Root

| Command                | What it does                             |
| ---------------------- | ---------------------------------------- |
| `npm run dev`          | Backend + frontend + agent, one terminal |
| `npm run format`       | Prettier across the repo                 |
| `npm run format:check` | CI-friendly Prettier check               |

A pre-commit hook (Husky + lint-staged) runs Prettier and ESLint on staged files.

## API surface (current)

| Method | Path                         | Auth    | Notes                              |
| ------ | ---------------------------- | ------- | ---------------------------------- |
| GET    | `/health`                    | public  | Liveness probe                     |
| GET    | `/`                          | public  | Redirect to `FRONTEND_URL`         |
| POST   | `/api/auth/sign-up/email`    | public  | Email + password, sets a session   |
| POST   | `/api/auth/sign-in/email`    | public  | Sets a session cookie              |
| GET    | `/api/auth/get-session`      | cookie  | Current session and user           |
| POST   | `/api/auth/sign-out`         | cookie  | Clears the session                 |
| \*     | `/api/auth/*`                | —       | Everything else Better Auth serves |
| PUT    | `/api/user/:userID`          | session | Update profile (own user only)     |
| PUT    | `/api/user/:userID/settings` | session | Update theme preference            |

`/api/*` is rate limited to 300 requests / 15 min per IP.

Responses follow `{ success, message, data }` for OK and
`{ success: false, error: { message, code, details } }` for failures. Better Auth is the one
exception — it serves `/api/auth` in its own shape.

**Not yet built**, and the bulk of the work ahead: document upload routes, the chat route
that proxies to `agent/`, document and conversation models, and the four frontend pages.
The upload plumbing (`middleware/upload.ts`, `utils/storage.ts`) is ready to mount.

## Authentication

[Better Auth](https://better-auth.com) owns `/api/auth`, keeps sessions in httpOnly
cookies, and stores credentials in their own collection — never on the user document. It
uses the same MongoDB connection the app already has, so nothing else is required.

### Signing in

**There is no public sign-up.** `/api/auth/sign-up/email` returns
`EMAIL_PASSWORD_SIGN_UP_DISABLED` and the login page has no registration form, because an
open endpoint here is an open door to an account that can spend model tokens.

Create accounts from the backend:

```bash
cd backend
npm run seed:user                                     # the demo account
npm run seed:user -- you@acme.com 'your-password'     # a specific one
npm run seed:user -- you@acme.com 'pw' Jane Doe
```

The script enables sign-up for its own process only — the running server stays closed. It
is idempotent: re-running on an existing email reports that and changes nothing. It does
not reset a password; delete the user and re-run, or use the reset flow.

To re-open public registration, set `AUTH_ALLOW_SIGNUP=true` and restore the sign-up branch
in `frontend/src/pages/Login.tsx`.

`AUTH_MIN_PASSWORD_LENGTH` defaults to **6**, not the usual 8. Better Auth enforces it on
**sign-in as well as sign-up**, so raising it above the length of an existing password
locks that account out with a plain "wrong password" and no clue why. Raise it to 8 or more
— and reissue any shorter passwords — before this is exposed outside the demo.

### Writing protected routes

```ts
import { requireAuth } from '../auth/index.js';

router.get('/things', requireAuth, (req, res) => {
  const { id, email, firstName } = req.authUser!;
  // ...
});
```

`req.authUser.id` is an opaque string, not a Mongo `ObjectId`. Type owner fields as
`String` and compare ids as strings.

### Data model

Better Auth creates its own collections on first use:

| Collection     | Holds                                                         |
| -------------- | ------------------------------------------------------------- |
| `user`         | `name`, `email`, `emailVerified`, plus the additional fields  |
| `account`      | Credentials — the password hash lives here, never on `user`   |
| `session`      | Active sessions: token, expiry, IP, user agent                |
| `verification` | Email-verification / reset tokens (created when first needed) |

Three `additionalFields` are declared on `user`: `firstName`, `lastName`,
`themePreference` (default `'dark'`).

### Frontend

`frontend/src/lib/auth-client.ts` exports a typed client:

```ts
import { signIn, signUp, signOut, useSession } from '@/lib/auth-client.ts';

const { data: session } = useSession();
await signIn.email({ email, password });
```

It deliberately sets no `baseURL`, so calls go to `/api/auth` on the current origin and the
Vite proxy forwards them. That keeps the session cookie first-party — no CORS preflight and
nothing for browser third-party-cookie blocking to reject.

### Notes

- **Password reset and email verification are wired to Resend.** Better Auth generates the
  link and hands it to the email triggers, so with no `RESEND_API_KEY` the reset link is
  logged to the console and still works locally.
- **`BETTER_AUTH_DB_TRANSACTIONS` stays off by default.** MongoDB transactions need a
  replica set; a standalone `mongod` — including `docker compose up mongo` — rejects them.
  Turn it on for Atlas or any replica set. (`npm run db` runs a single-node replica set, so
  it supports them.)
- The Better Auth handler is mounted **before** `express.json()` in `app.ts`. It reads the
  raw request stream; a body parser that has already consumed it yields empty payloads.
- Express 5 spells the wildcard `/api/auth/*splat`, not `/api/auth/*`.

## S3 object storage (optional)

Where uploaded filings land. Like everything optional here it ships wired but **inert**:
with `AWS_S3_BUCKET` unset, `connectS3()` logs a debug line and returns `null`, and every
non-upload route works unchanged. Name a bucket and it connects at boot.

```bash
# backend/.env
AWS_S3_BUCKET=my-filings
AWS_REGION=us-east-1
AWS_ACCESS_KEY_ID=...        # optional — see below
AWS_SECRET_ACCESS_KEY=...
```

Credentials are optional by design. Omit both keys in production and the AWS SDK uses its
default provider chain — an IAM role on EC2/ECS/Lambda, `~/.aws/credentials`, or SSO — which
avoids long-lived keys in your environment. Setting one key without the other is a boot error.

Because it is plain S3 API, `AWS_S3_ENDPOINT` points the same code at **Cloudflare R2, MinIO,
DigitalOcean Spaces or Backblaze B2**.

> This is the document store, and it is separate from the **S3 Vector Bucket** the agent
> embeds into. Don't conflate the two buckets.

### Uploading

`src/utils/storage.ts` wraps the SDK. Two upload paths, and the choice matters:

**Small files through your server** — a single filing, a thumbnail, a document:

```ts
import { uploadImage, withUploadErrors } from '../middleware/upload.js';
import { buildObjectKey, uploadObject, getPublicUrl } from '../utils/storage.js';

router.post(
  '/documents',
  requireAuth,
  withUploadErrors(uploadImage.single('file')),
  async (req, res) => {
    const file = req.file!;
    const key = await uploadObject({
      key: buildObjectKey(file.originalname, `filings/${req.authUser!.id}`),
      body: file.buffer,
      contentType: file.mimetype,
    });
    res.json(successResponse({ key, url: getPublicUrl(key) }, 'Document uploaded'));
  },
);
```

**Large files straight to S3** — a multi-hundred-megabyte filing archive. Hand the browser a
presigned URL so the bytes never touch Node:

```ts
const key = buildObjectKey(filename, 'filings');
const url = await getUploadUrl(key, 'application/pdf'); // client PUTs the file to this URL
```

The multer middleware buffers files in memory, which is the right trade for small documents
but would put a 2GB archive into RSS — use the presigned path for those.

`withUploadErrors()` turns rejected files (wrong type, too large) into 400s in the standard
error envelope. Prefer it to mounting `uploadErrorHandler` mid-route: a 4-argument error
handler in the middle of a route chain defeats Express's type inference and leaves the next
handler's `req`/`res` implicitly `any`.

### API

| Function                                                          | Purpose                                                                                  |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `uploadObject({ key, body, contentType })`                        | Upload a Buffer, string or stream. Switches to multipart automatically for large bodies. |
| `uploadFile(path, key?)`                                          | Stream a local file to S3                                                                |
| `getObjectBuffer(key)`                                            | Download into a Buffer — small objects only                                              |
| `downloadToFile(key, path)`                                       | Stream to disk, constant memory                                                          |
| `getDownloadUrl(key, expiresIn?)`                                 | Presigned GET for private objects                                                        |
| `getUploadUrl(key, contentType)`                                  | Presigned PUT for direct browser upload                                                  |
| `getPublicUrl(key)`                                               | Permanent URL via `AWS_S3_PUBLIC_URL` (CDN) or the bucket                                |
| `objectExists(key)` / `deleteObject(key)` / `deleteObjects(keys)` | Housekeeping; deletes batch in 1000s                                                     |
| `listObjects(prefix, maxKeys?)`                                   | Paginated listing                                                                        |
| `buildObjectKey(filename, prefix?)`                               | Timestamped, slugified, collision-proof key                                              |

Always run user filenames through `buildObjectKey()` — it slugifies, appends a random suffix
so two `10-K.pdf` uploads never overwrite each other, and strips path traversal.

### Notes

- **ACLs are off by default.** Buckets created since April 2023 have Object Ownership set to
  "bucket owner enforced" and reject any ACL with `AccessControlListNotSupported`. Serve
  public files through CloudFront or a bucket policy. `AWS_S3_ACL` exists for older buckets.
- **A failed bucket check warns rather than exits**, unlike Mongo. An object-level IAM policy
  (`GetObject`/`PutObject` without `s3:ListBucket`) legitimately returns 403 from
  `HeadBucket` while uploads work fine, and S3 is not needed to serve ordinary requests.
- Presigned PUTs require `requestChecksumCalculation: 'WHEN_REQUIRED'`, already set in
  `config/s3.ts` — the SDK v3 default signs a checksum of an empty body and S3 then rejects
  the real upload with a 403.
- The upload middleware currently accepts image and video MIME types. **Add the document
  types you need** (`application/pdf`, `text/html`, `text/plain`) to
  `src/middleware/upload.ts` before wiring the filing-upload route.

## Email — Resend (optional)

Transactional mail, gated on one API key. **With no `RESEND_API_KEY` every message is logged
to the console instead of being sent**, so signup and password reset work on a laptop with no
Resend account, and the test suite never touches the network. Add a key and the same code
sends for real — nothing else changes.

```bash
# backend/.env
RESEND_API_KEY=re_xxxxxxxxxxxx
EMAIL_FROM=Acme <no-reply@acme.com>   # must be a domain verified in Resend
APP_NAME=Acme
```

```bash
npm run email:check                     # key + sending domain
npm run email:check -- you@acme.com     # ...and send one real message
```

### Layout

```
src/email/
  index.ts              public surface
  client.ts             transport: retries, idempotency, timeouts, error parsing
  render.ts             one description → text + HTML
  triggers.ts           app events → emails; never throw
  templates/
    welcome.ts
    passwordReset.ts
    emailVerification.ts
    notification.ts     generic one-off
```

### Triggers

An email is fired by naming an app event, not by assembling a message at the call site:

```ts
import { emailTriggers } from '../email/index.js';

void emailTriggers.userRegistered({ email, firstName });
void emailTriggers.notified(user, { subject: 'Your analysis is ready', paragraphs: ['...'] });
```

**Triggers never throw.** By the time mail goes out the caller has already committed — the
user row is written, the token is stored. Turning a mail failure into a 500 would tell someone
"something went wrong" _after_ their password was reset, which is worse than a missing email.
Failures are logged; `await` the returned result if a caller genuinely needs to know.

Better Auth calls `passwordResetLink` and `emailVerificationLink` itself.

### Adding a template

Each template turns data into `{ subject, text, html }`. Describe the message once and
`renderEmail` builds both versions — writing each message twice is how the plain-text and HTML
copies drift apart:

```ts
export function analysisReadyEmail(data: { firstName: string; url: string }): EmailMessage {
  return renderEmail({
    subject: `Your ${env.APP_NAME} analysis`,
    paragraphs: [`Hi ${data.firstName},`, 'Your filing analysis is ready.'],
    button: { label: 'View analysis', url: data.url },
  });
}
```

Everything is escaped, including the subject — it lands in `<title>`. All CSS is inline
because many clients discard `<style>` blocks.

### Behaviour worth knowing

- **Retries are selective.** Throttling (429), contention (409) and 5xx are retried;
  400/401/403/404/422 are permanent and fail immediately — retrying a 403 for an unverified
  domain just reaches the same outcome three times more slowly. Resend's `retry-after` header
  wins over local backoff.
- **Idempotency keys are derived from the message**, not random. A double-submitted password
  reset sends one email; a genuinely new reset carries a new link, so it sends.
- **`from` must be a verified domain.** Anything else is `403 not authorized to send emails
from <domain>`. The default `onboarding@resend.dev` is Resend's shared testing sender and
  only delivers to the address on your own Resend account.
- A `200` from Resend means _accepted_, not _delivered_. Bounces only arrive via webhooks.
- Up to 50 recipients per send; more is rejected before any request is made.

## Local database (no install required)

`npm run dev` boots MongoDB on your machine without installing it, and without Docker. Run it
in the foreground when you want to watch it:

```bash
cd backend && npm run db
```

```
  MongoDB   mongodb://127.0.0.1:27017/template

  Data persists in backend/.devdata — 'npm run db:reset' wipes it.

Ready. Press Ctrl+C to stop.
```

This is a **real mongod**, not an emulator — `mongodb-memory-server-core` fetches an official
build and runs it as a child process. Ctrl+C shuts it down cleanly.

What it does for you:

- **Reads your `.env`.** The port and database name come from `MONGODB_URI`, so the script
  serves exactly what the app connects to.
- **Persists data** in `backend/.devdata/` (gitignored). `npm run db:reset` starts over.
- **Skips remote hosts.** If `MONGODB_URI` points at Atlas, nothing local is started.
- **Runs a 1-node replica set**, so transactions and change streams work the same way they do
  in production.
- **Fails loudly on port conflicts** rather than half-starting.

### You normally don't run it yourself

`npm run dev` starts with `scripts/ensure-db.ts`:

1. Resolves the same `.env` config the app will use.
2. Skips anything remote (Atlas).
3. Probes the port. Something already listening — your own `npm run db`, Homebrew, Docker,
   another project — is used as-is.
4. Otherwise starts `dev-db.ts` as a **detached background process** (log in
   `backend/.devdata/mongo.log`, pid in `mongo.pid`) and waits for the port to answer before
   the server boots.

The background process deliberately outlives the dev server: `tsx watch` restarts on every
save, and a database restarting with it would be useless. Manage it with:

| Command             | What it does                                            |
| ------------------- | ------------------------------------------------------- |
| `npm run db:status` | Target and up/down, and whether this project started it |
| `npm run db:stop`   | SIGTERM to the recorded pid — clean shutdown, data kept |
| `npm run db:reset`  | Stop, then delete `backend/.devdata`                    |
| `npm run dev:no-db` | Skip the check entirely                                 |

If it doesn't come up, `ensure-db` prints the tail of its log, the log path, and the port to
check — and `npm run dev` stops rather than starting a server that can't connect.

### Trade-offs

- The MongoDB binary (~75 MB) downloads on first `npm run db` into a cache.
- Changing the port after first run invalidates the replica-set config baked into `.devdata`
  — run `npm run db:reset` after changing it.
- This is a development convenience. Production uses a real managed database.

## Running everything in Docker

```bash
cp .env.example .env            # SITE_ADDRESS and PUBLIC_URL
./scripts/bootstrap-env.sh      # writes the shared secrets into the service files
docker compose up -d --build
```

Four services behind one Caddy front door, which terminates TLS, proxies `/api`, serves
the SPA, and serves the three presentation decks at `/decks/v1`, `/decks/v2`, `/decks/v3`.
Only Caddy publishes ports — 80, 443, and 443/udp. The backend and the agent are reachable
only on the private compose network.

Each service builds from its own context — `backend/Dockerfile`, `frontend/Dockerfile`,
`agent/Dockerfile`. There is no root Dockerfile and there should not be one;
`docker-compose.yml` and `Caddyfile` are the only root-level deployment artifacts.

**There is no database container.** The database is MongoDB Atlas, named in full by
`MONGODB_URI` in `backend/.env`, so the host holds no database state and is disposable.

**There is no root `.env` full of secrets.** Each service reads its own file through
`env_file:`, and the root `.env` carries only the two values that describe where the
deployment lives:

| File            | Holds                                                                                         |
| --------------- | --------------------------------------------------------------------------------------------- |
| `.env` (root)   | `SITE_ADDRESS`, `PUBLIC_URL`                                                                  |
| `backend/.env`  | `MONGODB_URI`, `JWT_SECRET`, `BETTER_AUTH_SECRET`, `AGENT_SHARED_SECRET`, the document bucket |
| `agent/.env`    | `AGENT_MODEL` and its key, the vector bucket, LangSmith, `AGENT_SHARED_SECRET`                |
| `frontend/.env` | build-time `VITE_*` only — never a secret, since Vite inlines them into the bundle            |

`AGENT_SHARED_SECRET` appears in two files and the copies must match exactly;
`scripts/bootstrap-env.sh` writes both from a single generated value, and on a re-run
adopts whichever value already exists rather than minting a new one.

Nothing `depends_on` the agent, deliberately: the API must still serve auth, filings and
saved threads while the agent is down or still downloading its embedding model. The
`hf-cache` volume persists that model (`fin-mpnet-base`, ~400 MB) across restarts.

The backend reaches the agent at `AGENT_URL` — `http://agent:8000` inside the compose
network, `http://localhost:8000` in local development.

Full runbook, including the first-boot sequence and troubleshooting:
**[docs/DEPLOY.md](docs/DEPLOY.md)**.

## Env vars

### Backend (`backend/.env`)

**In development you need no `.env` at all.** `npm run dev` falls back to
`mongodb://127.0.0.1:27017/template` and a signing secret derived from the project path,
printing a warning so the fallback is never silent.

**In production both are required** and the server refuses to start without them:

```
MONGODB_URI=mongodb://localhost:27017/template
JWT_SECRET=<at-least-32-chars>
```

`JWT_SECRET` signs Better Auth sessions — the name is historical. The development secret is
derived, not random, so it survives `tsx watch` reloads; a random one would sign you out on
every file save. It is never used when `NODE_ENV=production`.

Everything else is optional and grouped by the feature it turns on:

| Group | Set this to switch it on                                               | Off by default means                     |
| ----- | ---------------------------------------------------------------------- | ---------------------------------------- |
| Core  | `NODE_ENV`, `PORT`, `LOG_LEVEL`, `APP_NAME`, `FRONTEND_URL`            | sensible defaults                        |
| Auth  | `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `BETTER_AUTH_DB_TRANSACTIONS` | secret falls back to `JWT_SECRET`        |
| S3    | `AWS_S3_BUCKET`                                                        | skipped at boot; uploads unavailable     |
| Email | `RESEND_API_KEY`                                                       | messages logged to the console, not sent |

`backend/.env.example` documents every variable with its default; the Zod schema in
`src/config/env.ts` is the source of truth. A _malformed_ value is always a boot error, in
every environment — the development fallbacks fill in a missing variable, they never paper
over a typo.

### Frontend (`frontend/.env`)

```
VITE_API_URL=http://localhost:3000
```

Only used by the Vite dev proxy; in production the frontend is served behind the same origin
(or routed to `/api`). Keeping every call same-origin is also what keeps the Better Auth
session cookie first-party.

### Agent (`agent/.env`)

Owned by `agent/` — see [agent/README.md](agent/README.md). The model key, LangSmith
credentials, embedding model and vector bucket config live there, **not** in
`backend/.env`. The backend's only knowledge of the agent is `AGENT_URL` and the shared
secret it signs with.

One variable picks both provider and model:

```
AGENT_MODEL=openai:gpt-5.5             # needs OPENAI_API_KEY
AGENT_MODEL=anthropic:claude-sonnet-5  # needs ANTHROPIC_API_KEY
```

The agent validates that the key matching `AGENT_MODEL` is present and names the missing
one if it is not.

## Deployment

All three processes run on **one host** with `docker compose`, behind Caddy. The agent
holds a ~400 MB embedding model in memory, reports run in-process for up to ten minutes,
and chat answers stream as server-sent events — an always-on VM satisfies all three with
no cold starts, where a serverless target satisfies none of them.

| Piece      | Target                                                    |
| ---------- | --------------------------------------------------------- |
| everything | one DigitalOcean droplet, 4 vCPU / 8 GB, `docker compose` |
| database   | MongoDB Atlas — not on the droplet                        |
| TLS        | Caddy, automatic, no certbot                              |

See **[docs/DEPLOY.md](docs/DEPLOY.md)** for why Cloudflare, RunPod and Bedrock were
ruled out, and for the exact commands.
