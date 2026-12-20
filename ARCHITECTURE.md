# ARCHITECTURE.md — Backend & Frontend Map

The map of the Node/React half of this repo: what the stack is, where every file lives, the
conventions that must be followed, and how to extend it correctly.

**Read this before writing any code in `backend/` or `frontend/`.**

`agent/` (Python, LangChain) is a separate process with its own documentation. The one rule
that spans the boundary: **every LLM call lives in `agent/`.** The Node backend holds no
model SDK and no API key.

---

## 1. Stack

| Layer                     | Technology                                    | Version                       | Notes                                                           |
| ------------------------- | --------------------------------------------- | ----------------------------- | --------------------------------------------------------------- |
| Runtime                   | Node.js                                       | >= 20 (CI uses 22)            | ESM only — `"type": "module"` in both apps                      |
| Language                  | TypeScript                                    | 5.7                           | `strict`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax`    |
| API framework             | Express                                       | 5.x                           | **v5** — async errors auto-forward to the error handler         |
| Database                  | MongoDB + Mongoose                            | 8.x                           | Single connection, established before the server listens        |
| Auth                      | Better Auth                                   | 1.7.x                         | Cookie sessions; the only auth path                             |
| Validation (runtime env)  | Zod                                           | 3.x                           | Boot-time env validation, process exits if invalid              |
| Validation (request body) | express-validator                             | 7.x                           | Chain arrays + shared `validate` middleware                     |
| Logging                   | Pino + pino-http                              | 9.x / 10.x                    | `pino-pretty` in development only                               |
| Security                  | helmet, cors, express-rate-limit, compression | —                             | Applied globally in `app.ts`                                    |
| Build tool (frontend)     | Vite                                          | 6.x                           | Dev server proxies `/api` to the backend                        |
| UI library                | React                                         | 19.x                          | **React Compiler enabled** via babel plugin                     |
| Routing                   | React Router                                  | 7.x                           | `BrowserRouter` in `main.tsx`, `<Routes>` in `App.tsx`          |
| Styling                   | Tailwind CSS                                  | **v4**                        | Via `@tailwindcss/vite` — **no `tailwind.config.js`**           |
| Components                | shadcn/ui                                     | —                             | `components.json` present, `zinc` base, CSS variables           |
| Icons                     | lucide-react                                  | —                             | Configured as the shadcn icon library                           |
| Object storage (optional) | AWS SDK v3 + multer                           | 3.x / 2.x                     | S3-compatible: also R2, MinIO, Spaces, Backblaze                |
| Email (optional)          | Resend over raw `fetch`                       | —                             | No SDK — explicit retry policy and idempotency keys             |
| Testing                   | Vitest                                        | **5.x** backend, 2.x frontend | `supertest` + `mongodb-memory-server` (backend), `jsdom`        |
| Formatting / linting      | Prettier + ESLint 9 (flat config)             | —                             | Enforced pre-commit via Husky + lint-staged                     |
| Containers                | Docker + docker-compose                       | —                             | mongo + backend + nginx-served frontend                         |
| CI                        | GitHub Actions                                | —                             | Parallel backend/frontend jobs: lint → typecheck → test → build |

The two apps are on different Vitest majors on purpose: Better Auth's optional peer
`@tanstack/react-start` requires `vite >= 7`, which conflicts with the Vite 5 that Vitest 2
pins. The backend was moved to Vitest 5 (and carries `vite` as a devDependency, which Vitest 5
declares as a peer) so `npm install` resolves without `--legacy-peer-deps`. The frontend
already has Vite 6 as a direct dependency, so it never hit the conflict.

`mongodb` is pinned to `~6.20.0` to match the range Mongoose pins. Two copies of the driver
produce structurally identical but nominally incompatible `Db` types, which breaks the Better
Auth adapter at compile time.

**`backend/` and `frontend/` are two independent npm projects, not a monorepo.** Each has its
own `package.json`, `package-lock.json` and `node_modules`. The root `package.json` holds
_only_ shared tooling. There is no workspace linking — never add one app as a dependency of
the other, and never hoist their dependencies to the root.

---

## 2. File map

```
.
├── package.json                 Root: Husky + lint-staged + Prettier ONLY
├── docker-compose.yml           mongo(7) + backend + frontend(nginx); agent behind a profile
├── .prettierrc.json             Shared formatting rules (single quotes, 100 cols, trailing commas)
├── .husky/pre-commit            Runs lint-staged on staged files
├── .github/workflows/ci.yml     Two jobs: backend + frontend — lint, typecheck, test, build
├── ARCHITECTURE.md              This file
├── .env.example                 Root: read by docker-compose ONLY, not by the apps
│
├── agent/                       Python / LangChain — separate process, own docs
│   ├── Dockerfile               uv → venv → uvicorn on 8000 (compose profile `agent`)
│   └── .dockerignore            Keeps .venv and __pycache__ out of the build context
│
├── backend/
│   ├── package.json             Express/Mongoose deps + dev/build/start/test scripts
│   ├── tsconfig.json            module: NodeNext  ← forces .js import extensions
│   ├── tsconfig.build.json      Build-only config: rootDir src, excludes tests
│   ├── vitest.config.ts         node environment, includes tests/**/*.test.ts
│   ├── eslint.config.js         Flat config, typescript-eslint
│   ├── Dockerfile               3-stage: deps → build → runtime (node:22-alpine, USER node)
│   ├── .env.example             Copy to .env — only MONGODB_URI and JWT_SECRET are required
│   ├── scripts/                 Dev tooling. Typechecked, but excluded from the build
│   │   ├── dev-db-lib.ts        Shared: .env → db config, port probes, pid files
│   │   ├── dev-db.ts            `npm run db` — a local MongoDB in the foreground
│   │   ├── ensure-db.ts         Runs first in `npm run dev` — starts it if it isn't up
│   │   ├── stop-db.ts           `npm run db:stop`
│   │   ├── db-status.ts         `npm run db:status` — target + up/down
│   │   └── email-check.ts       `npm run email:check` — Resend key/domain preflight
│   ├── src/
│   │   ├── server.ts            Entry: connect Mongo → S3 → listen → graceful shutdown
│   │   ├── app.ts               Express assembly: middleware order, /health, route mounting
│   │   ├── auth/
│   │   │   ├── better-auth.ts   betterAuth() instance, built lazily once Mongo is connected
│   │   │   └── index.ts         requireAuth + req.authUser
│   │   ├── config/
│   │   │   ├── env.ts           Zod schema for process.env. Exits on invalid. Import `env` — NEVER read process.env directly
│   │   │   ├── logger.ts        Pino instance. Import `logger` — never use console.log
│   │   │   ├── mongo.ts         connectDB() / disconnectDB()
│   │   │   ├── db-hint.ts       Turns a refused local connection into "start the database"
│   │   │   └── s3.ts            OPTIONAL — no-ops unless AWS_S3_BUCKET is set
│   │   ├── email/               OPTIONAL — logs to console without RESEND_API_KEY
│   │   │   ├── client.ts        Transport: retry policy, idempotency, timeouts, error parsing
│   │   │   ├── render.ts        One description → text + HTML (escaped, inline CSS)
│   │   │   ├── triggers.ts      App events → emails. Never throw
│   │   │   └── templates/       welcome, passwordReset, emailVerification, notification
│   │   ├── controllers/
│   │   │   └── userController.ts  updateProfile, updateSettings
│   │   ├── routes/
│   │   │   └── user.ts          PUT /:userID, PUT /:userID/settings
│   │   ├── middleware/
│   │   │   ├── upload.ts        multer for images + video, withUploadErrors()
│   │   │   ├── validation.ts    validate + express-validator chains per endpoint
│   │   │   └── errorHandler.ts  AppError class, notFoundHandler, globalErrorHandler
│   │   └── utils/
│   │       ├── helpers.ts       successResponse() / errorResponse() — the response envelope
│   │       └── storage.ts       S3 upload/download/presign/delete/list helpers
│   └── tests/
│       ├── health.test.ts       Smoke: /health and the 404 shape (no database)
│       ├── auth.test.ts         Better Auth end-to-end against a real in-process MongoDB
│       ├── env.test.ts          Development fallbacks and production requirements
│       ├── email.test.ts        Rendering, escaping, retry classification, triggers
│       ├── email-transport.test.ts  Retries/idempotency/headers against a stubbed fetch
│       ├── storage.test.ts      Key generation, content types, disabled path
│       └── upload.test.ts       multer accept/reject via real HTTP
│
└── frontend/
    ├── package.json             React/Vite deps + dev/build/preview/test scripts
    ├── vite.config.ts           React Compiler, Tailwind v4 plugin, @ alias, port 5173, /api proxy, vitest jsdom
    ├── tsconfig.app.json        Bundler resolution, allowImportingTsExtensions, erasableSyntaxOnly
    ├── components.json          shadcn/ui config — style default, baseColor zinc, iconLibrary lucide
    ├── eslint.config.js         Flat config + react-hooks + react-refresh
    ├── Dockerfile               build → nginx:1.27-alpine static serve
    ├── nginx.conf               SPA fallback config for the container
    ├── index.html               Root HTML — <title> lives here
    ├── .env.example             VITE_API_URL (dev proxy target only)
    ├── public/favicon.svg
    └── src/
        ├── main.tsx             createRoot + StrictMode + BrowserRouter
        ├── App.tsx              <Routes> — ALL routes are declared here
        ├── index.css            Tailwind v4 entry: @import, CSS vars for :root and .dark, @theme inline
        ├── lib/
        │   ├── utils.ts         cn() — clsx + tailwind-merge
        │   └── auth-client.ts   Better Auth React client (no baseURL → same-origin via proxy)
        ├── pages/
        │   ├── Home.tsx         Placeholder — replace with the four real pages
        │   └── Home.test.tsx    Colocated test (renderToStaticMarkup)
        └── components/ui/       shadcn primitives: button, card, separator
```

---

## 3. Conventions that are not optional

### 3.1 Backend imports must end in `.js`

`backend/tsconfig.json` uses `"module": "NodeNext"`. Every **relative** import of a local
TypeScript file must carry a `.js` extension, even though the file on disk is `.ts`:

```ts
import { env } from './config/env.js'; // ✅ correct — file is env.ts
import { requireAuth } from '../auth/index.js'; // ✅
import { env } from './config/env'; // ❌ runtime crash: ERR_MODULE_NOT_FOUND
```

Package imports (`express`, `mongoose`) take no extension. This is the single most common
way to break the backend.

### 3.2 Every API response uses the envelope

Built by `backend/src/utils/helpers.ts`. Never hand-write a response body.

```ts
// success
res.status(200).json(successResponse(data, 'Human readable message'));
// → { success: true, message: "...", data: {...} }

// failure
res.status(400).json(errorResponse('Message', 'MACHINE_CODE', details));
// → { success: false, error: { message, code, details } }
```

Existing error codes: `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `VALIDATION_ERROR`,
`SERVER_ERROR`, `USER_NOT_FOUND`, `UPLOAD_ERROR`, `EMAIL_CHANGE_UNSUPPORTED`. Add new
`SCREAMING_SNAKE_CASE` codes as needed — the frontend branches on `error.code`, never on
`error.message`.

One exception, by design: **Better Auth serves `/api/auth/*` and uses its own response
shape**, not this envelope. Everything the app itself writes uses the envelope.

### 3.3 Config comes from `env.ts`, logs come from `logger.ts`

```ts
import { env } from '../config/env.js'; // ✅  process.env.FOO  ❌
import { logger } from '../config/logger.js'; // ✅  console.log      ❌
```

Adding a config value means adding it to **three** places: the Zod schema in
`config/env.ts`, `backend/.env.example`, and your local `backend/.env`.

`MONGODB_URI` and `JWT_SECRET` are the only required variables, and **only in production**.
Outside production `env.ts` fills them in — `mongodb://127.0.0.1:27017/template` and a
secret derived from `process.cwd()` — so a fresh clone runs with `npm run dev` and no `.env`,
with a warning on stderr. A _malformed_ value still exits in every environment: the fallback
covers a missing variable, never a typo'd one.

If the value also needs to reach the Docker stack, add it to `docker-compose.yml` under the
backend service and to the **root** `.env.example`, which exists only for compose
interpolation and configures nothing by itself.

**Agent configuration does not belong here.** The model key, LangSmith credentials,
embedding model and vector bucket live in `agent/.env`.

### 3.4 Express 5 handles async errors for you

Express 5 forwards rejected promises from route handlers to the global error handler
automatically. Do **not** install `express-async-handler` and do not wrap handlers in
try/catch purely to call `next(err)`. Throw `AppError` for expected failures:

```ts
import { AppError } from '../middleware/errorHandler.js';
throw new AppError('Filing not found', 404, 'FILING_NOT_FOUND');
```

### 3.5 Middleware order in `app.ts` is load-bearing

`helmet → compression → pino-http → cors → cookieParser → **Better Auth handler** → body
parsers → rateLimit('/api') → /health → / → routes → notFoundHandler → globalErrorHandler`.

New routes mount **after** the rate limiter and **before** `notFoundHandler`. The two
error handlers always stay last, in that order.

The Better Auth handler sits **before `express.json()`** and that placement is required: it
reads the raw request stream, and a body parser that has already consumed it hands Better
Auth an empty body. Its route is `app.all('/api/auth/*splat', ...)` — the named wildcard is
Express 5 syntax; the Express 4 spelling `/api/auth/*` throws at startup.

### 3.6 Tailwind v4 has no config file

All theming lives in `frontend/src/index.css`: CSS custom properties under `:root` and
`.dark`, exposed to Tailwind through `@theme inline`. To change brand colors, edit the
oklch values there — do not create `tailwind.config.js`, it will be ignored.

Dark mode is a **class variant** (`@custom-variant dark (&:is(.dark *))`). It activates
when `.dark` is present on an ancestor — put it on `<html>`. Nothing toggles it yet; the
stored `themePreference` (a Better Auth additional field) exists to drive it.

### 3.7 Frontend path alias and import extensions

`@/` resolves to `frontend/src/` (configured in both `vite.config.ts` and
`tsconfig.app.json`). Local imports carry explicit `.tsx`/`.ts` extensions —
`allowImportingTsExtensions` is on. Match the surrounding style:

```tsx
import { Button } from '@/components/ui/button.tsx';
import { HomePage } from './pages/Home.tsx';
```

`erasableSyntaxOnly` is enabled — no TS `enum`, no constructor parameter properties.
`noUnusedLocals` / `noUnusedParameters` are on, so an unused import fails the build.

### 3.8 Protect routes with `requireAuth`, read `req.authUser`

```ts
import { requireAuth } from '../auth/index.js';

router.get('/things', requireAuth, (req, res) => {
  const { id, email, firstName } = req.authUser!;
});
```

`req.authUser.id` is a Better Auth string id, not a Mongo `ObjectId`. Treat it as an opaque
string. Do **not** call `auth.api.getSession` directly in route code.

### 3.9 The frontend talks to `/api`, always

The Vite dev server proxies `/api/*` → `http://localhost:3000`, and in production nginx
serves the same origin. Fetch relative paths (`fetch('/api/documents')`). Do not build
absolute `http://localhost:3000` URLs into components — that breaks production and CORS.

### 3.10 The backend never calls an LLM

No model SDK, no API key, no prompt construction in `backend/`. A chat or analysis request
is proxied to `env.AGENT_URL`, where the `agent/` service owns the LangChain harness,
retrieval and LangSmith tracing. Putting a second LLM client in Node splits the trace and
duplicates the prompt logic.

Nothing in compose `depends_on` the agent, and that is deliberate: auth, uploads and
profile routes must keep serving when the agent is down. Treat an unreachable agent as a
503 on the chat route, not a dead API.

---

## 4. What already exists

### API surface

| Method | Path                         | Auth    | Handler                            |
| ------ | ---------------------------- | ------- | ---------------------------------- |
| GET    | `/health`                    | public  | inline in `app.ts`                 |
| GET    | `/`                          | public  | redirect to `FRONTEND_URL`         |
| POST   | `/api/auth/sign-up/email`    | public  | Better Auth                        |
| POST   | `/api/auth/sign-in/email`    | public  | Better Auth                        |
| GET    | `/api/auth/get-session`      | cookie  | Better Auth                        |
| POST   | `/api/auth/sign-out`         | cookie  | Better Auth                        |
| \*     | `/api/auth/*`                | —       | Everything else Better Auth serves |
| PUT    | `/api/user/:userID`          | session | `userController.updateProfile`     |
| PUT    | `/api/user/:userID/settings` | session | `userController.updateSettings`    |

`/api/*` is rate limited to 300 requests / 15 min per IP.

No upload routes are mounted. `middleware/upload.ts` and `utils/storage.ts` are the plumbing
for you to add your own.

### Data model

**Better Auth owns the user store** and creates its own collections on first use:

| Collection     | Holds                                                          |
| -------------- | -------------------------------------------------------------- |
| `user`         | `name`, `email`, `emailVerified`, plus additional fields below |
| `account`      | Credentials — the password hash lives here, never on `user`    |
| `session`      | Active sessions: token, expiry, IP, user agent                 |
| `verification` | Email-verification / reset tokens (created when first needed)  |

Three `additionalFields` are declared on `user`: `firstName`, `lastName`,
`themePreference` (default `'dark'`).

There is **no Mongoose model yet.** The app's own collections — documents, filings, chunks,
conversations, citations — are the next thing to design.

### Optional subsystems — wired, inert until configured

| Subsystem | Switched on by   | Without it                                      |
| --------- | ---------------- | ----------------------------------------------- |
| S3        | `AWS_S3_BUCKET`  | Skipped at boot; upload helpers throw if called |
| Email     | `RESEND_API_KEY` | Every message is logged to the console instead  |

### Not yet built — expect to add these

- **Document upload routes** (plumbing exists in `middleware/upload.ts` + `utils/storage.ts`;
  the MIME allow-list still needs PDF and HTML).
- **A chat route that proxies to `agent/`**, plus conversation persistence.
- **Models**: documents/filings, conversations, messages, citations.
- **The four frontend pages** — `/chat`, `/upload`, `/login`, `/document-analysis`. Only a
  placeholder `Home.tsx` exists.
- No frontend API client for the app's own routes, and no protected-route wrapper.
- No dark-mode toggle wired to `themePreference`.
- No database indexes beyond Better Auth's own.
- No background jobs, caching, or websockets — document ingestion will likely want a job.

---

## 5. How to extend

### Add a resource (model → controller → route)

1. **Model** — `backend/src/models/Thing.ts`. Typed `Schema<Attrs, Model, Methods>`,
   `{ timestamps: true }`, export both named and default.
2. **Validation** — add an express-validator chain to `backend/src/middleware/validation.ts`.
3. **Controller** — `backend/src/controllers/thingController.ts`, one exported
   `RequestHandler` per action, returning `successResponse` / `errorResponse`.
4. **Routes** — `backend/src/routes/thing.ts`:
   `router.post('/', requireAuth, createThingValidation, validate, createThing);`
5. **Mount** — in `app.ts`: `app.use('/api/thing', thingRoutes);` (before `notFoundHandler`).
6. **Scope by owner** — user-owned documents get an owner field indexed on
   `req.authUser!.id`. That id is an opaque string, so type the field `String` rather than
   `Schema.Types.ObjectId`, and compare ids as strings.

### Add a page

1. Create `frontend/src/pages/Thing.tsx`, exporting a named component.
2. Register it in `App.tsx`: `<Route path="/thing" element={<ThingPage />} />`.
3. Compose from `@/components/ui/*`; pull new primitives with
   `cd frontend && npx shadcn@latest add dialog input label textarea` — they land in
   `src/components/ui/` and follow `components.json`.
4. Use `cn()` from `@/lib/utils.ts` to merge conditional classes.

### Add an env var

Zod schema in `config/env.ts` → `.env.example` → local `.env`. All three, or boot fails.
Agent-only config goes in `agent/.env` instead.

---

## 6. Commands

| Where    | Command                                           | Does                                                             |
| -------- | ------------------------------------------------- | ---------------------------------------------------------------- |
| root     | `npm install`                                     | Installs Husky + lint-staged + Prettier, activates git hooks     |
| root     | `npm run format`                                  | Prettier across the repo                                         |
| backend  | `npm run dev`                                     | `ensure-db` (starts MongoDB if down) → `tsx watch src/server.ts` |
| backend  | `npm run dev:no-db`                               | `tsx watch src/server.ts` only — you manage the database         |
| backend  | `npm run db`                                      | A local MongoDB in the foreground, no system install             |
| backend  | `npm run db:status` / `npm run db:stop`           | What's up / stop what this project started                       |
| backend  | `npm run db:reset`                                | Stops it, then deletes `backend/.devdata`                        |
| backend  | `npm run email:check`                             | Resend key + sending-domain preflight                            |
| backend  | `npm run build` / `npm start`                     | Compile to `dist/` / run compiled output                         |
| backend  | `npm run typecheck` / `npm run lint` / `npm test` | Must all pass — CI runs them                                     |
| frontend | `npm run dev`                                     | Vite on **5173**, HMR, proxies `/api`                            |
| frontend | `npm run build` / `npm run preview`               | Typecheck + bundle / serve the bundle                            |
| frontend | `npm run typecheck` / `npm run lint` / `npm test` | Must all pass — CI runs them                                     |
| root     | `docker compose up -d --build`                    | the whole stack behind Caddy on **80/443** — see docs/DEPLOY.md  |

Ports in local development: frontend **5173**, backend **3000**, agent **8000**, mongo
**27017**. The presentation decks are served by `npm run present` / `present:immersive` /
`present:open` on **8080** / **8081** / **8082**.

Under `docker compose` only Caddy is published, on **80**, **443** and **443/udp**;
everything else is reachable only on the private compose network. There is no database
container — the deployed database is MongoDB Atlas.

---

## 7. Environment variables

**`backend/.env`** — all validated by Zod at boot.

Twenty-seven variables are defined. **Two are required in production and none in
development** — everything else has a default or switches an optional subsystem off when
absent. `backend/.env.example` documents every one with its default; treat the Zod schema as
the source of truth and that file as its mirror.

| Var            | Required | Default                 | Notes                                                        |
| -------------- | -------- | ----------------------- | ------------------------------------------------------------ |
| `MONGODB_URI`  | **yes**  | —                       | Must parse as a URL                                          |
| `JWT_SECRET`   | **yes**  | —                       | **Minimum 32 characters**. Signs Better Auth sessions        |
| `NODE_ENV`     | no       | `development`           | `development` \| `production` \| `test`                      |
| `PORT`         | no       | `3000`                  |                                                              |
| `FRONTEND_URL` | no       | `http://localhost:5173` | CORS origin, `/` redirect target, Better Auth trusted origin |
| `LOG_LEVEL`    | no       | `info`                  | fatal\|error\|warn\|info\|debug\|trace                       |
| `APP_NAME`     | no       | `Template`              | Email subjects, layout, User-Agent                           |

The rest fall into three groups:

| Group | Trigger          | Other vars                                                             |
| ----- | ---------------- | ---------------------------------------------------------------------- |
| Auth  | —                | `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `BETTER_AUTH_DB_TRANSACTIONS` |
| S3    | `AWS_S3_BUCKET`  | `AWS_REGION`, credentials, `_ENDPOINT`, `_PUBLIC_URL`, `_ACL`, limits  |
| Email | `RESEND_API_KEY` | `EMAIL_FROM`, `EMAIL_REPLY_TO`, `EMAIL_DRY_RUN`, timeout, attempts     |

The AWS key/secret pair must be set together; setting one without the other is a deliberate
boot error.

**`frontend/.env`** — `VITE_API_URL` (dev proxy target only; production uses same-origin `/api`).

**`agent/.env`** — owned by the Python agent. `AGENT_MODEL` and its matching key
(`OPENAI_API_KEY` or `ANTHROPIC_API_KEY`), LangSmith, embeddings, vector
bucket. Never duplicate these into `backend/.env`.

Never commit `.env`. Only `VITE_`-prefixed vars reach the browser — and everything that
reaches the browser is public. Secrets belong in `backend/.env` or `agent/.env` exclusively.

---

## 8. Gotchas

1. **Missing `.js` on a backend relative import** → `ERR_MODULE_NOT_FOUND` at runtime, and
   `tsc --noEmit` catches it. Most frequent failure in this codebase.
2. **`JWT_SECRET` under 32 chars** → server exits immediately at boot with a Zod error. A
   _missing_ one is fine outside production (it is derived); a _too-short_ one never is.
3. **Creating `tailwind.config.js`** → silently ignored. Tailwind v4 config is CSS-side.
4. **Unused import in the frontend** → `noUnusedLocals` fails `npm run build`, so CI fails.
5. **Hardcoding `http://localhost:3000` in frontend fetches** → works in dev, breaks in
   production and trips CORS.
6. **`docker compose up` without `SITE_ADDRESS` or `PUBLIC_URL` set** → compose aborts by
   design (`${SITE_ADDRESS:?...}`), naming the variable rather than booting with a blank
   hostname and failing at certificate issuance. The secrets themselves no longer pass
   through compose at all; they arrive via each service's own `env_file`.
7. **Adding a route after `notFoundHandler`** → every request to it 404s.
8. **Mounting anything that parses a body before the Better Auth handler** → Better Auth
   receives an empty body and every sign-in fails. It must stay above `express.json()`.
9. **`BETTER_AUTH_DB_TRANSACTIONS=true` against a standalone `mongod`** → every write fails
   with _"Transaction numbers are only allowed on a replica set member or mongos"_.
   Transactions need a replica set. `npm run db` runs a single-node replica set locally, and
   Atlas is a replica set, so both support them — a bare `mongod` does not.
10. **Writing `/api/auth/*` instead of `/api/auth/*splat`** → Express 5 throws at startup.
11. **A send failure never becomes a 500.** Email triggers swallow and log, so a broken
    Resend key is silent — run `npm run email:check` rather than waiting for a bug report.
12. **The local database outlives `npm run dev`.** `ensure-db` starts it detached on purpose,
    so stopping the dev server leaves it up (`npm run db:status` to see, `npm run db:stop` to
    stop). The flip side: it does **not** survive a reboot, and starting the server with bare
    `tsx watch` or `npm run dev:no-db` skips the check — that is the one way back to
    `ECONNREFUSED` at boot. The server's fatal log line names the fix.
13. **`req.authUser.id` is not an ObjectId.** Casting it to one throws. Owner fields are
    `String`.
14. **Only backend tests that need MongoDB start one.** `auth.test.ts` spins up
    `mongodb-memory-server`; the rest never open a connection, which is why `health.test.ts`
    asserts only `/health` and the 404 shape. No test touches the network.
15. **The upload middleware does not accept PDFs yet.** `IMAGE_TYPES` and `VIDEO_TYPES` in
    `src/middleware/upload.ts` are the allow-list; a filing upload needs document types added
    there or multer rejects it with `UPLOAD_ERROR`.
16. **Putting an LLM call in `backend/`** → splits the LangSmith trace and duplicates prompt
    logic that belongs in `agent/`. Proxy to `env.AGENT_URL` instead.
17. **`${VAR:?}` inside a profile-gated compose service** → Compose interpolates the whole
    file before it filters by profile, so a required variable in the `agent` service breaks a
    plain `docker compose up`. Only `JWT_SECRET` uses `:?`; everything else takes a default.
18. **No `hf-cache` volume on the agent** → every container start re-downloads
    `fin-mpnet-base` (~400MB). The volume mounts at `HF_HOME` (`/app/.cache/huggingface`).
