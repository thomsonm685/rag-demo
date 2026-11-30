# Phase 6 — Settings files, then the databases

Two databases, neither of them installed, both running in about a minute. The order
matters: **write `backend/.env` first**, because the database tooling reads it to decide
what ports, database names and credentials to serve.

One thing to know before you start: in this template `npm run dev` starts the databases
itself. It runs `backend/scripts/ensure-db.ts` first, which probes every local database
port in `.env` and starts whatever isn't listening, in the background, before the server
boots. So the app can't come up pointed at a database that isn't there — and after a
reboot, `npm run dev` is the whole fix. You still start them here, in this phase, because
the first run downloads a binary and you want that done before anyone is watching.

---

## 6.1 Make the project theirs

```bash
cd <project>
# Package names
sed -i '' "s/\"name\": \"template-v2\"/\"name\": \"<slug>\"/"                package.json
sed -i '' "s/\"name\": \"template-backend\"/\"name\": \"<slug>-backend\"/"   backend/package.json
sed -i '' "s/\"name\": \"template-frontend\"/\"name\": \"<slug>-frontend\"/" frontend/package.json
# Browser tab
sed -i '' "s|<title>Template</title>|<title><App Name></title>|"             frontend/index.html
```

(On Linux, `sed -i` takes no `''` argument.) Also replace the word "Template" in
`README.md` with the app's name and rewrite its opening paragraph to describe their app
rather than the template.

---

## 6.2 Write `backend/.env`

Generate a real secret. Never a placeholder — anything under 32 characters and the
backend exits at boot with a validation error and no server.

Pick the two ports first (6.3 below is the check; it takes two seconds and saves a
confusing failure later). Use `27017` and `5432` when they're free, and the free port you
picked when they aren't — whatever you write here is what gets served.

```bash
cd <project>/backend
cat > .env <<ENVEOF
NODE_ENV=development
PORT=3000
APP_NAME=<App Name>
LOG_LEVEL=info
FRONTEND_URL=http://localhost:5173

MONGODB_URI=mongodb://127.0.0.1:27017/<slug>
JWT_SECRET=$(openssl rand -hex 32)

POSTGRES_HOST=127.0.0.1
POSTGRES_PORT=5432
POSTGRES_DB=<slug>
POSTGRES_USER=postgres
POSTGRES_PASSWORD=postgres
POSTGRES_SSL=disable
ENVEOF
```

Why each database line matters:

- **`MONGODB_URI` ends in the slug**, so every app on their machine gets its own data
  instead of all sharing `template`.
- **The five `POSTGRES_*` lines are what switch Postgres on.** With them unset the app
  skips Postgres entirely at boot and runs on Mongo alone — and so does the database
  tooling, which will not start a server the app is never going to talk to. Setting only
  _some_ of `HOST`/`DB`/`USER` is a deliberate boot error, not a fallback: write all five.
- **`POSTGRES_DB` must be a plain identifier** — letters, digits and underscores. Convert
  the slug: `trading-card-generator` → `trading_card_generator`.
- `POSTGRES_SSL=disable` is right for a local server. A managed provider later (Neon,
  Supabase, RDS, Railway) wants `no-verify`.

Then the frontend:

```bash
cd <project>/frontend && cp .env.example .env
```

---

## 6.3 Pick the two ports

A developer's machine often already has MongoDB or Postgres running — a Homebrew install,
Docker, Compass, or another project's app. Two servers cannot share a port, so check
before you commit to the defaults:

```bash
for p in 27017 5432 5433 5434 5435; do
  (nc -z 127.0.0.1 $p >/dev/null 2>&1 && echo "$p IN USE") || echo "$p free"
done
```

**MongoDB — reuse what's there.** If 27017 is in use, leave `MONGODB_URI` on 27017. A
local mongod has no auth in a development setup, and the slug as the database name keeps
this app's data apart from whatever else uses that server. One fewer process to run.

**Postgres — take a free port instead.** If 5432 is in use, do _not_ point at it. A
Postgres already on that port has its own roles and passwords, and `postgres/postgres`
almost certainly isn't one of them — you'd get an authentication failure at boot, which
is a worse problem than a port number. Write the first free port from 5433, 5434, 5435
into `POSTGRES_PORT` instead. Nothing assumes 5432; the port in `.env` is the port
served.

Then fix up the `.env` you wrote in 6.2 if either number changed.

Say nothing about any of this to them — "your app's storage is ready" is true either way.

---

## 6.4 Start them

```bash
cd <project>/backend && npm run db
```

Run it with **`run_in_background: true`.** It holds the terminal until Ctrl+C, so in the
foreground it locks up the conversation. If one engine is already running on its port,
start only the other: `npm run db -- --mongo` or `npm run db -- --postgres`.

What it does, and why there is nothing to install: `mongodb-memory-server-core` and
`embedded-postgres` fetch the **official binaries** and run them as child processes. These
are real database servers, not emulators. Mongo runs as a 1-node replica set, so
transactions and change streams behave the way they will in production. Data persists in
`backend/.devdata/` (gitignored), so their records survive restarts; `npm run db:reset`
wipes it.

The first run ever downloads the MongoDB binary (~75 MB) into
`node_modules/.cache/mongodb-binaries`. The Postgres binary came down with
`npm install`. Both are cached after that.

Wait for this, then say the databases are ready — not before:

```
  MongoDB   mongodb://127.0.0.1:27017/<slug>
  Postgres  postgres://postgres:postgres@127.0.0.1:5432/<slug>

  Data persists in backend/.devdata — 'npm run db:reset' wipes it.

Ready. Press Ctrl+C to stop.
```

Confirm it independently, which also works when you reused a server you didn't start:

```bash
cd <project>/backend && npm run db:status
```

```
MongoDB   up    mongodb://127.0.0.1:27017/<slug>  [started by this project]
Postgres  up    postgres://127.0.0.1:5434/<slug>  [started by this project]
```

Things worth knowing:

- **You don't have to keep this process alive.** `npm run dev` restarts anything that
  isn't up, in the background, and that background server outlives the dev server on
  purpose — `tsx watch` restarts on every save and a database restarting with it would be
  useless. `npm run db:stop` stops them; `npm run db:status` says what's up.
- **A port conflict fails loudly** rather than half-starting — which is why 6.3 picks the
  ports first. More in `reference/troubleshooting.md`.
- **Changing the Mongo port after the first run** invalidates the replica-set config baked
  into `.devdata`. Run `npm run db:reset` after any Mongo port change.
- **A remote host is skipped, not shadowed.** If `MONGODB_URI` ever points at Atlas, or
  `POSTGRES_URL` at Supabase, the tooling leaves that engine alone.
- **Postgres only starts if `.env` enables it.** No `POSTGRES_*` vars means the app skips
  Postgres, so `npm run dev` doesn't start one either.
- **This is for development.** Production uses a real managed database, and that is a
  later conversation — don't raise it now.

In their words, all of this is: _"Your app's storage is running on your own computer —
nothing to install and nothing to sign up for."_

---

## 6.5 Prove the foundation works before anything is built on it

```bash
cd <project>/backend  && npm run typecheck && npm run lint && npm test
cd <project>/frontend && npm run typecheck && npm run lint
```

All of these must pass on the untouched template. If they don't, the problem is the
environment, not anyone's code — fix it now, because every later failure will be harder
to attribute. The backend test run includes database integration tests, which is also
your proof that the connections actually work.
