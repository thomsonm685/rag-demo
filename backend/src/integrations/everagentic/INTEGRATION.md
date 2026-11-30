# Everagentic integration

**Optional.** Read `../README.md` first — especially the rule about writes, and the one
about the admin API.

Everagentic runs agents. A server holds **definitions** on disk and compiles them into
runnable agents, routers, models and journeys. You call one by name and get text back. The
definitions are live and shared: other apps and other people use the same workspace.

---

## Glossary

| Term                    | Means                                                                                                               |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------- |
| **Workspace** (`scope`) | A namespace of definitions. Usually a customer name, which is why listing them is authenticated.                    |
| **Agent**               | One definition with a prompt and a tool loadout. `/agent/{id}` calls it directly.                                   |
| **Router**              | Reads each agent's description and delegates. `/router/{id}` when you don't know who should answer.                 |
| **Model**               | Text in, same text in that voice out.                                                                               |
| **Journey**             | A fixed set of steps across several agents and models, rendered through a template. Its own request/response shape. |
| **Finalizer**           | A model that rewrites an agent's answer in its voice, preserving facts. `skip_finalizer: true` gets the draft.      |
| **Chat**                | `?chat=<id>` makes a call a turn in a persisted conversation.                                                       |

---

## What you need

| Thing                       | Where it comes from                                                                                                    |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `EVERAGENTIC_BASE_URL`      | Whoever runs it. There is no public host to default to — the deployment is a single host, and the URL is given to you. |
| `EVERAGENTIC_API_KEY`       | The **invoke** key. Runs agents, routers, models, journeys, and reads the manifests.                                   |
| `EVERAGENTIC_SCOPE`         | The workspace id you're allowed to call.                                                                               |
| `EVERAGENTIC_ALLOW_WRITES`  | Leave unset until the owner decides. **Nothing here runs without it** — see below.                                     |
| `EVERAGENTIC_ADMIN_API_KEY` | Don't. See "The admin API".                                                                                            |

---

## Every run counts as a write

An agent run looks like a chat call and isn't one: the agent has tools, and those tools can
write through Everstream into real systems. So `invoke()` and `runJourney()` are classified
`write`, and with `EVERAGENTIC_ALLOW_WRITES` unset they throw `UnsafeOperationError`
instead of calling anything.

That's intentional friction. Reads — `/health`, `/status`, `GET /api`, `GET /api/{scope}` —
work without the flag, and they're enough to prove configuration is right before any run
happens.

---

## The call surface this client covers

Headers: `X-API-Key` always; `X-Everstream-Token` for agents that read Everstream as the
end user; `x-request-id` is honoured and echoed, so pass yours and one id spans both sides'
logs.

| Method | Endpoint                    | Client                          | Risk            |
| ------ | --------------------------- | ------------------------------- | --------------- |
| GET    | `/health`                   | `health()`                      | read            |
| GET    | `/status`                   | `status()`                      | read            |
| GET    | `/api`                      | `listWorkspaces()`              | read            |
| GET    | `/api/{scope}`              | `getWorkspaceManifest(scope?)`  | read            |
| POST   | `/api/{scope}/agent/{id}`   | `invoke('agent', id, message)`  | write           |
| POST   | `/api/{scope}/router/{id}`  | `invoke('router', id, message)` | write           |
| POST   | `/api/{scope}/model/{id}`   | `invoke('model', id, message)`  | write           |
| POST   | `/api/{scope}/journey/{id}` | `runJourney(id, request)`       | write           |
| POST   | `…/stream`                  | `stream()` → throws             | not implemented |
| any    | `/admin/api/…`              | not implemented                 | destructive     |

`GET /api/{scope}` is the runtime manifest — what the workspace _exposes_. Use it to build
a chooser or an MCP tool list.

### What to adjust

- **Journey shapes.** `runJourney<TRequest, TResponse>` is generic and unconstrained on
  purpose: each journey has its own body and its own response, documented in
  `Everagentic/agents/JOURNEYS.md`. Fill the types in from there. Don't infer them from a
  response you saw once.
- **Streaming.** Every invoke route has a `/stream` twin returning server-sent events, same
  body and headers. `stream()` throws rather than guessing the event format — implement it
  against §3.5 of `BACKEND_INTEGRATION.md` if you need it.
- **Chat ids.** Namespaced per workspace and per definition, and yours to choose. Pick
  unguessable ones: anyone who can call your backend with a known chat id resumes that
  conversation.

---

## Using it

```ts
import { EveragenticClient } from '../integrations/everagentic/index.js';

const client = new EveragenticClient();

// Reads — no flag needed, and the right way to verify configuration.
await client.status();
const manifest = await client.getWorkspaceManifest();

// A run — throws unless EVERAGENTIC_ALLOW_WRITES=true.
const result = await client.invoke('agent', 'support', 'Can I still return this?', {
  chatId: conversation.id, // omit for a one-shot answer
  metadata: { userId: user.id }, // echoed into their trace
  requestId: req.header('x-request-id') ?? undefined,
});
result.response; // the answer
result.trace; // per-agent model_calls, tool_calls, token counts
```

One behavioural difference worth knowing: **without `?chat=`, the reply never ends in a
question** — the server enforces it, because on a single-response endpoint nobody can
answer one. With a chat id, the agent may ask for clarification.

---

## Errors

Bodies are `{ "detail": "..." }` with no code. `IntegrationHttpError.status` is what you
switch on.

| Status | Means                                         | Do                                                                                              |
| ------ | --------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| 401    | Wrong or missing `X-API-Key`                  | Configuration. Not retryable.                                                                   |
| 404    | No such workspace or definition               | Surface as "not found".                                                                         |
| 409    | The definition exists but is disabled         | Tell the user it's switched off.                                                                |
| 422    | Malformed body, e.g. empty `message`          | Your bug.                                                                                       |
| 502    | The run failed                                | Retryable; the detail names the cause.                                                          |
| 503    | A model is misconfigured                      | Operator problem. **The detail names environment variables — don't pass it through to a user.** |
| 504    | Exceeded their request timeout (default 300s) | Retryable. Keep `EVERAGENTIC_TIMEOUT_MS` at or above theirs.                                    |

---

## The admin API

`/admin/api/…` creates and edits definitions. **This scaffold does not implement it, and
you should not add it.**

Everagentic's own standing rule is that an existing definition is changed through its admin
UI and nowhere else: a programmatic edit is adopted silently, is hard to trace, and has
already cost that project days of work reverting itself. An agent definition is also shared
— editing one changes behaviour for every app and person using that workspace, none of whom
asked this app to do that.

`everagenticAdminApi()` exists only to throw with a pointer to this section. If the owner
of this app and the owner of Everagentic both decide otherwise, write those calls in your
own module, deliberately, with the reasoning in the commit — don't inherit them from a
scaffold.

---

## Reading list

The map first; it's honest about which docs are current and which are historical letters
that describe behaviour that has since changed.

1. `Everagentic/DOCUMENTATION-MAP.md` — the inventory. Read §0 before bundling or fetching
   anything: the root docs live on one laptop with no git remote, and the published
   artifacts are private to their owner.
2. `Everagentic/CLAUDE.md` — 47 lines of hard rules. Includes the definition-editing rule
   above and "nothing goes live without telling Michael".
3. `Everagentic/agents/BACKEND_INTEGRATION.md` — the contract this client is built from.
   The most load-bearing integration doc in that repo.
4. `Everagentic/agents/JOURNEYS.md` — before calling any journey.
5. `Everagentic/agents/workspaces/<scope>/INTEGRATION.md` and `AGENTS.md` — how the agents
   in that workspace are instructed, and what they expect from a caller. Read-only: those
   files are definitions.

Also worth knowing from the map: the definitions in that repo are the **seed** copy, and
the live ones on the server have diverged. Don't treat a repo file as proof of what's
running — `GET /api/{scope}` is.
