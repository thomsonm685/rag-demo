# Everstream integration

**Optional.** Read `../README.md` first — especially the rule about writes.

Everstream is a data gateway. It exposes a set of self-describing **tools** over HTTP, and
decides per caller which ones they can see. You don't integrate with "the Everstream API"
so much as discover which tools your token can reach and call those.

---

## Glossary

| Term              | Means                                                                                                                   |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------- |
| **Tool**          | One callable operation, e.g. `instinct.find_drills`. Has an id, a JSON input schema, a JSON output schema and examples. |
| **Module**        | A group of tools, e.g. `athlete`, `modus`, `instinct`. Visibility is per module per team.                               |
| **Account token** | A signed JWT, 30-day expiry, identifying one Everstream user. The bearer for every call.                                |
| **Per-run token** | A short-lived, narrowly scoped token minted for one agent run. Minting is destructive in this scaffold's terms.         |
| **Job**           | An async operation (usually an agent journey) you poll by id.                                                           |

---

## What you need

| Thing                     | Where it comes from                                                                                                                                                                                                                                         |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `EVERSTREAM_BASE_URL`     | Whoever runs Everstream. The public app is `https://everstream.app`; a separate prod agent host exists (`https://everstream-86397c086428.herokuapp.com`). **Ask which one you should use** — don't guess, and prefer a non-production host if there is one. |
| `EVERSTREAM_TOKEN`        | An account JWT, for server-to-server calls. For per-user access use the `/connect` flow instead and store a token per user.                                                                                                                                 |
| `EVERSTREAM_REDIRECT_URI` | Only for the `/connect` flow. Its host must be added to Everstream's approved-return-hosts allow-list by someone there, or the flow refuses to mint.                                                                                                        |
| `EVERSTREAM_ALLOW_WRITES` | Leave unset. The owner sets it if and when the app should write.                                                                                                                                                                                            |

---

## The call surface this client covers

Everything is `Authorization: Bearer <token>`. The token decides what's visible.

| Method | Endpoint                                                      | Client                           | Risk                |
| ------ | ------------------------------------------------------------- | -------------------------------- | ------------------- |
| GET    | `/api/tools`                                                  | `listTools()`                    | read                |
| GET    | `/api/tools/:id`                                              | `getTool(id)`                    | read                |
| GET    | `/api/tools/openapi.json` · `/api/tools/:module/openapi.json` | `getOpenApiSpec(module?)`        | read                |
| GET    | `/api/tools/mcp.json` · `/api/tools/:module/mcp.json`         | `getMcpManifest(module?)`        | read                |
| GET    | `/api/jobs/:jobId`                                            | `getJob(id)`                     | read                |
| POST   | `/api/tools/:id/invoke`                                       | `invokeTool(id, input)`          | depends on the tool |
| POST   | `/api/tokens/per-run`                                         | `mintPerRunToken(body, confirm)` | destructive         |

Two things not covered, on purpose:

- **`POST /api/tools/:id`** — the REST-style alias where the body _is_ the input and the
  response _is_ the output. Identical semantics to `/invoke`; one way is enough.
- **`POST /api/modules/<name>/sharing-kit/mint`** — mints a 7-day scoped account token.
  Credential minting from a scaffolded app isn't a thing we do. Write it yourself if the
  owner decides otherwise.

### How a tool invoke gets classified

Every invoke is a POST, including read-only tools, so the guard reads the **tool id**:

- `athlete.get_profile`, `modus.list_exercises` → read, allowed.
- `modus.update_plan`, `athlete.create_insight` → write, needs `EVERSTREAM_ALLOW_WRITES=true`.
- anything matching `delete|publish|approve|revoke|mint|…` → destructive, refused without
  explicit human confirmation.
- a verb the guard doesn't recognise → treated as a **write**, not a read.

Check the manifest (`getTool(id)`) before you assume which bucket you're in. If a read-only
tool is misclassified as a write, fix the tool id pattern in `../safety.ts` — don't disable
the guard.

---

## Using it

```ts
import { EverstreamClient } from '../integrations/everstream/index.js';

// Per-user: token comes from this user's /connect callback, not from .env.
const client = new EverstreamClient({ token: user.everstreamToken });

const tools = await client.listTools(); // [] means no module access, not an error
const manifest = await client.getTool('instinct.find_drills');
// manifest.inputSchema is JSONSchema 2020-12 — build your request from it.

const output = await client.invokeTool<FindDrillsInput, FindDrillsOutput>('instinct.find_drills', {
  description: 'curveball low and away',
  count: 3,
});
```

`invokeTool` is generic and unconstrained because the shapes live in the tool's own schema.
**That is the part you adjust**: define the input and output types from `inputSchema` /
`outputSchema`, or generate them from `getOpenApiSpec()`.

---

## "Sign in with Everstream"

For per-user access. `connect.ts` has the two pure functions; `routes.example.ts` has the
routes in this template's idiom.

1. Redirect the user to `buildConnectUrl({ state })` — `<base>/connect?redirect_uri=…&state=…`.
2. Store `state` in their session.
3. Everstream signs them in if needed, then 302s back to
   `{redirect_uri}?everstreamToken=<jwt>&state=<state>`.
4. `readConnectCallback(req.query, expectedState)` checks the state and hands back the token.
5. Store the token against that user. Don't log it.

Two facts worth internalising:

- **The redirect host must be allow-listed at Everstream.** Get yours added before testing,
  or every attempt fails at their end with nothing to debug at yours.
- **There is no refresh.** On `TOKEN_EXPIRED`, send the user through `/connect` again. If
  they still have an Everstream session it's silent.

---

## Errors

`IntegrationHttpError` carries `status` and `remoteCode` from `{ error: { code, message } }`.

| Code                             | Means                                                         | Do                                                                 |
| -------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------ |
| `UNAUTHORIZED` · `INVALID_TOKEN` | No usable bearer                                              | Re-run `/connect`. Warn the user if it repeats.                    |
| `TOKEN_EXPIRED`                  | Past 30 days                                                  | Re-run `/connect`. Expected, not an incident.                      |
| `NOT_FOUND`                      | No such tool **or** you can't see it — deliberately ambiguous | Never tell a user "that doesn't exist". Check their module access. |
| `FORBIDDEN`                      | Per-tool denial                                               | Same handling as `NOT_FOUND`.                                      |
| `INVALID_REQUEST`                | Your input didn't match the schema                            | Read `error.message`, then re-read `inputSchema`.                  |
| `TOOL_FAILED` · `INTERNAL`       | Their side threw                                              | Surface something generic. Don't retry a write.                    |

---

## Reading list

Start at the manifest — it indexes everything else, including live machine-readable specs
and per-module docs:

1. `Everstream/docs/AGENT_DOC_MANIFEST.md` — the index. Read this first.
2. `Everstream/docs/EVERSTREAM_INTEGRATION.md` — auth, tool shapes, errors. This file is
   transcribed from it.
3. `Everstream/docs/CLAUDE_AGENT_INTEGRATION.md` — if an AI client will call the tools.
4. `GET /api/tools/openapi.json` with your token — the authoritative, current contract. If
   it disagrees with any document, including this one, the spec wins.
5. The module doc for whatever you're calling (§2 of the manifest) and its contract specs
   (§3) before sending anything that writes.
