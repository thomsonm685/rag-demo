# Troubleshooting

You fix these. The person you're building for should never see an error message — only
the one sentence that tells them what _they_ need to do, if anything.

---

## "Postgres connection failed" / "MongoDB connection failed" at boot

```
FATAL: Postgres connection failed
  target: "postgres://postgres:********@127.0.0.1:5434/their_app"
  err: connect ECONNREFUSED 127.0.0.1:5434
```

The database isn't running, and the server exits rather than starting half-connected.
`npm run dev` is supposed to prevent this — it runs `scripts/ensure-db.ts` first, which
starts any local database in `.env` that isn't listening. So when you see this, one of
these is true:

| Cause                                                                                         | Fix                                                                                                                                                                                           |
| --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The server was started another way — `tsx watch`, `npm run dev:no-db`, an old process manager | Use `npm run dev`.                                                                                                                                                                            |
| The app predates this template version and has no `scripts/ensure-db.ts`                      | `cd backend && npm run db` (background) and leave it; or copy `scripts/dev-db-lib.ts`, `ensure-db.ts`, `stop-db.ts`, `db-status.ts` and the `dev`/`db:*` script lines over from the template. |
| `ensure-db` ran but the engine never came up                                                  | It prints the tail of `backend/.devdata/<engine>.log` and stops. Read that log.                                                                                                               |
| Something non-database owns the port                                                          | `lsof -ti:<port>`. Pick a free port in `backend/.env` (see below).                                                                                                                            |
| Postgres is up but refuses the login                                                          | The error says `password authentication failed`, not `ECONNREFUSED` — you're pointed at somebody else's Postgres. Move to a free port and let this project serve its own.                     |

Start from the facts, not a guess:

```bash
cd backend && npm run db:status
```

```
MongoDB   up    mongodb://127.0.0.1:27017/their_app  [started by this project]
Postgres  down  postgres://127.0.0.1:5434/their_app
```

Then `npm run dev` again — or `npm run db` in the background if you want to watch it
start. Never tell the person anything beyond "starting it back up now".

---

## The databases won't start

`cd backend && npm run db` starts real MongoDB and Postgres binaries as child processes
(`npm run dev` does the same thing in the background). Nothing is installed, so most
failures here are a port, a download, or a stale data directory — not a missing
database.

### A port is already in use

```
✖ MongoDB port 27017 is already in use.
```

The script refuses to half-start, which is correct. Find what's holding it:

```bash
lsof -ti:27017    # or :5432 for Postgres
```

| What's holding it                                                | Fix                                                                                                                                                                                                                            |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Another **MongoDB** (another project, Homebrew, Docker, Compass) | Use it. Leave `MONGODB_URI` on that port — local mongod has no auth and the database _name_ keeps the data apart.                                                                                                              |
| Another **Postgres**                                             | Don't use it: its roles and password won't be `postgres/postgres`, and you'd trade `ECONNREFUSED` for an auth failure. Move `POSTGRES_PORT` in `backend/.env` to a free port (5433, 5434…) and let this project serve its own. |
| Nothing recognisable                                             | Change the port in `backend/.env`. For Mongo, follow with `npm run db:reset` — see the next item.                                                                                                                              |

### "not running with --replSet" or Mongo won't come up after a port change

The replica-set config and the Mongo port are baked into `backend/.devdata` on first run.
Change the port afterwards and that directory is stale.

```bash
cd backend && npm run db:reset && npm run db
```

That deletes local development data. Say so first if they've entered anything real.

### The binary download fails

First run ever fetches MongoDB (~75 MB) into `node_modules/.cache/mongodb-binaries`.
Postgres came down with `npm install`.

- **Offline or a corporate proxy** → retry once, then set a mirror in `backend/.env`:
  `MONGOMS_DOWNLOAD_MIRROR=https://fastdl.mongodb.org`.
- **An unsupported platform build** → point it at an installed `mongod` instead:
  `MONGOMS_SYSTEM_BINARY=/usr/local/bin/mongod`.
- **Postgres binary missing from `node_modules`** → the backend install didn't finish.
  `cd backend && npm install`.

### Postgres never starts, and the app runs on Mongo alone

That is what happens when `backend/.env` has no `POSTGRES_*` vars: the app skips Postgres,
and so does `npm run dev` — nothing starts a server the app won't talk to. A bare
`npm run db` does start one, and prints a notice saying the app is ignoring it.

Write all five `POSTGRES_*` lines into `backend/.env` (see `workflow/4-databases.md`) and
restart the backend. Setting only some of `HOST`/`DB`/`USER` is a deliberate boot error,
not a fallback.

### Last resorts

Only if the embedded servers genuinely can't run on their machine:

- **Docker** — `docker compose up -d mongo`, and `docker compose --profile postgres up -d`
  for Postgres. Then `MONGODB_URI=mongodb://localhost:27017/<slug>`.
- **MongoDB Atlas free tier** — a browser signup, so it's a last resort for a
  non-technical person, not a first step. Walk them through
  <https://www.mongodb.com/cloud/atlas/register>, a free M0 cluster, a database user, and
  **Network Access → Allow access from anywhere**. Their connection string needs the slug
  inserted as the database name before the `?`:
  `mongodb+srv://<user>:<password>@<cluster>.mongodb.net/<slug>?retryWrites=true&w=majority`.
  URL-encode any `@ : / ? # [ ] %` in the password. `npm run db` detects the remote host
  and skips starting a local Mongo rather than shadowing it.

Never send someone to a signup page before trying `npm run db`.

## "UnsafeOperationError" / a call to Everstream or Everagentic was refused

```
UnsafeOperationError: Refused: "everstream tool modus.update_plan" would write to
everstream, and writes are off.
```

Not a bug — the guard in `backend/src/integrations/safety.ts` doing its job. Those two
systems are shared production infrastructure and the scaffolding ships with writes off.

Do **not** set `EVERSTREAM_ALLOW_WRITES` / `EVERAGENTIC_ALLOW_WRITES`, pass
`confirmDestructive`, relax the patterns in `safety.ts`, or replace the client with a bare
`fetch`. Ask the owner instead, in their words:

```
That would change data in the shared system, not just in your app. Want
me to turn that on for this one job?
```

If the refusal is a misclassification — a genuinely read-only tool whose id the guard
doesn't recognise — the fix is to teach `safety.ts` that verb, not to switch the guard off.
Background in [everstream-everagentic.md](everstream-everagentic.md).

Equally: if a call fails with `EverstreamNotConfiguredError` or
`EveragenticNotConfiguredError`, nothing is broken. The integration is optional and unset.
Unless someone asked for it, the right move is to stop calling it.

---

## The clone fails, or the plugin won't install

The template repo is **private**. Both the Phase 2 clone and
`/plugin marketplace add` go through git against a private repo, so both fail the same way
and both have the same fix. Run the Phase 0 probe before anything else — it distinguishes
"not signed in" from "no access", and those have completely different fixes:

```bash
REPO=thomsonm685/MERN-TEMPLATE
GIT_TERMINAL_PROMPT=0 git ls-remote -q "https://github.com/$REPO.git" HEAD >/dev/null 2>&1   && echo "access OK" || { gh auth status; gh repo view "$REPO" --json viewerPermission; }
```

| Symptom                                                                    | Cause                                                                       | Fix                                                                                                           |
| -------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `could not read Username`, `Authentication failed`, or a credential prompt | No git credentials                                                          | `! gh auth login` — they type it, not you. Answer **Yes** to "Authenticate Git with your GitHub credentials?" |
| `repository not found` / `Could not resolve to a Repository`               | **Permission, not a missing repo.** GitHub 404s private repos you can't see | The owner adds their account as a collaborator (read access is enough), and they accept the invite            |
| `gh auth status` green but git still fails                                 | `gh` has a token, git isn't using it                                        | `gh auth setup-git`                                                                                           |
| `gh: command not found`                                                    | —                                                                           | <https://cli.github.com>, or `brew install gh` on a Mac with Homebrew                                         |
| Signed in, invite sent, still refused                                      | Wrong account active                                                        | `gh api user --jq .login` to see who, `gh auth switch` to change                                              |
| `Permission denied (publickey)` on the SSH attempt                         | No usable SSH key                                                           | Ignore it — the script falls through to `gh repo clone`. Only chase it if all three attempts failed           |

Never retry a clone against an access error: nothing on their machine will change the
answer. Full flow, including what to say to them, in
[github-access.md](github-access.md).

---

## Node is missing or too old

The template needs Node 20+. Check with `node -v`.

Send them to <https://nodejs.org>, tell them to download the big green **LTS** button and
run the installer, then come back. After they confirm, re-check — a new terminal session
may be needed for the PATH to update, so if it still reports missing, that's why.

Never suggest nvm, asdf, or a version manager to a non-technical person.

---

## Backend won't start

Read the background output yourself. In order of likelihood:

| Symptom in the output                                                | Cause                           | Fix                                                                        |
| -------------------------------------------------------------------- | ------------------------------- | -------------------------------------------------------------------------- |
| `Invalid environment variables: { JWT_SECRET: [...] }`               | Secret shorter than 32 chars    | Regenerate: `openssl rand -hex 32`                                         |
| `Invalid environment variables: { MONGODB_URI: [...] }`              | Not a valid URL                 | Check for a missing `mongodb://` prefix or an unencoded password character |
| `MongoDB connection failed` / `Postgres connection failed` then exit | Database not reachable          | `npm run db:status`, then `npm run dev` — see the first section above      |
| `ERR_MODULE_NOT_FOUND` naming one of your files                      | A relative import missing `.js` | Add the extension. `npm run typecheck` finds all of them                   |
| `EADDRINUSE :::3000`                                                 | Something already on port 3000  | See "Port already in use"                                                  |

---

## Port already in use

```bash
lsof -ti:3000        # what's holding it
kill $(lsof -ti:3000)
```

If it's a previous run of this same app, killing it is safe. If it's something else the
person is using, change `PORT` in `backend/.env` **and** `VITE_API_URL` in
`frontend/.env` to match.

**Vite reassigns its own port automatically** (5174, 5175…) — don't fight it, just read
the real port out of the dev server output and hand them that URL.

---

## `npm install` failed

- **Network/registry error** → retry once. Then check they're online.
- **`EACCES` permission errors** → they've previously run npm with `sudo`. Don't suggest
  `sudo` again; install into a fresh folder in their home directory instead.
- **Node-version complaint from `engines`** → see "Node is missing or too old".
- **Corrupted partial install** → `rm -rf node_modules package-lock.json` in that one
  project, then reinstall. Do it per project (`backend/` or `frontend/`), never at the
  root for all three.

---

## Typecheck or lint failures in code you just wrote

| Message                                                | Cause                                                                                                  |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| `Cannot find module './x' ... did you mean './x.js'?`  | Backend relative import missing `.js`                                                                  |
| `'X' is declared but its value is never read`          | `noUnusedLocals` — delete the unused import                                                            |
| `All imports in import declaration are unused`         | Same                                                                                                   |
| `Type-only import must use 'import type'`              | `consistent-type-imports` is an **error** here                                                         |
| `Property 'authUser' does not exist on type 'Request'` | You're outside a `requireAuth` route, or missed importing from `auth/index.js` which augments the type |
| Enum / parameter-property errors in the frontend       | `erasableSyntaxOnly` — use a union type or a `const` object instead of `enum`                          |

Frontend **warnings** (like `react-refresh/only-export-components`) don't fail the build.
Backend warnings do — lint-staged runs the backend with `--max-warnings=0`.

---

## The page loads but nothing works

1. Is the backend actually up? `curl -s http://localhost:3000/health`
2. Are frontend calls hitting `/api/...` relative paths? An absolute
   `http://localhost:3000` bypasses the proxy and trips CORS.
3. Is the session cookie being sent? Every `fetch` to the app's own API needs
   `credentials: 'include'`. Missing it is the most common cause of a blanket 401.
4. 401s right after signing in usually mean the call went to an absolute
   `http://localhost:3000` URL instead of a relative `/api/...` one. That makes the cookie
   third-party, and the browser drops it. Keep everything same-origin through the proxy.
5. Changing `BETTER_AUTH_SECRET` (or `JWT_SECRET`, which it falls back to) invalidates every
   existing session — have them sign in again.

---

## Frontend tests fail after you replace the home page

`frontend/src/pages/Home.test.tsx` asserts on the template's placeholder text
("Template", "Welcome.", "Continue", "Cancel"). If you replaced or deleted that page,
update the test to match the real page or delete it — and say which you did. Don't leave
a red test behind, and don't weaken an assertion just to make it pass.

---

## They want to stop or restart everything

- **Stop:** kill the two background dev servers. The databases keep running in the
  background on purpose (`tsx watch` restarts constantly and a database restarting with it
  would be useless); `cd backend && npm run db:stop` takes them down too, and leaving them
  up is harmless.
- **The databases die on reboot, and that's fine.** `npm run dev` starts them again before
  the server boots, so a restart needs no extra step.
- **Restart later:** open the project folder in Claude Code and say "start my app" —
  `CLAUDE.md` tells the next session exactly which two commands to run.
