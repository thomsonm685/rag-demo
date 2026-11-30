# Everstream and Everagentic — only if they ask

**Default answer: don't.** Generated apps ship with dormant scaffolding for two internal
platforms at `backend/src/integrations/`. Nothing calls it. Leaving it exactly as it is, is
the correct outcome of almost every build.

Read this file only when one of these is true:

- The person said "Everstream" or "Everagentic" by name, or named something that only
  exists there — MODUS, athlete insights, training plans, Instinct drills, coach alerts.
- They asked for "the agent" / "the AI coach" and you have established they mean the
  Everagentic workspace, not the template's own `/api/ai` Claude routes.
- They handed you a token or a base URL for one of them.

"This app could use Everstream" is not a trigger. Neither is the folder being there.

---

## What's in the box

| Path (inside the generated app)         | What                                                                                                   |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `backend/src/integrations/README.md`    | The gate: the rules, and the turn-it-on checklist. **Read before any of the rest.**                    |
| `backend/src/integrations/safety.ts`    | The guard. Classifies every operation `read` / `write` / `destructive` and fails closed.               |
| `backend/src/integrations/http.ts`      | One JSON request, a timeout, both platforms' error envelopes → `IntegrationHttpError`. No retries.     |
| `backend/src/integrations/everstream/`  | Typed client for the tool gateway + the "Sign in with Everstream" redirect flow, and `INTEGRATION.md`. |
| `backend/src/integrations/everagentic/` | Typed client for the agent/journey invoke API, and `INTEGRATION.md`.                                   |
| `*/routes.example.ts`                   | Express routes in the template's idiom. Unmounted, typechecked, excluded from `dist`.                  |
| `tests/integrations.test.ts`            | Covers the guard, and fails if `app.ts` starts importing the scaffold.                                 |

The clients are written from the real contracts and typechecked — they are not verified
against a live server. Nobody has run these calls from the template. Treat the first call
as the integration test.

---

## The hard rules

These are not style preferences. Both systems are **shared production infrastructure** with
other apps and real users downstream; a mistake made from a freshly generated app lands in
someone else's data, and this app is not the thing that will notice.

1. **Never wire it up unless asked by name.** If in doubt, ask them — one sentence: "Do you
   want this app talking to Everstream, or is this its own data?"
2. **Never set `EVERSTREAM_ALLOW_WRITES` or `EVERAGENTIC_ALLOW_WRITES` yourself.** They
   default to false. The owner turns them on, having been told what it means.
3. **Never pass `confirmDestructive`.** It exists so a person can approve one specific
   destructive call. You approving your own is precisely the failure it prevents.
4. **Never route around `safety.ts`** with a bare `fetch`. If the guard refuses something,
   stop and report it. Do not "work around" it, do not relax the patterns to make a call
   go through, do not add an exception for your own call site.
5. **Never touch the Everagentic admin API** (`/admin/api/…`). It edits agent definitions
   that are live for everyone in that workspace. Everagentic's own standing rule is that
   existing definitions change through its admin UI and nowhere else. The scaffold doesn't
   implement it; keep it that way.
6. **Never mint a credential** — Everstream's per-run tokens or sharing kits — as part of
   a build. A leaked token cannot be un-leaked.
7. **Read before you write.** Discovery is free and read-only: list the tools, fetch the
   manifest, read the input schema. Do that, show them what's available, and let them
   choose what the app should do.
8. **Don't delete the folder on their behalf either**, unless they ask. It costs nothing and
   it's the only copy of these docs they'll have.

If a call fails because the guard refused it, that is the system working. Say so plainly:
_"That would write to a shared system, and I've left that switched off — do you want it
on?"_ Then wait for the answer.

---

## If they did ask — the order of work

1. **Confirm which system, and read-only or not.** Write it into the spec sheets as a real
   requirement, with the answer, so the next session doesn't have to re-ask.
2. **Get the credential and the base URL from them.** Never commit either; they go in
   `backend/.env`, which is gitignored. Ask whether a non-production host exists and use it.
3. **Read, in this order:**
   - `backend/src/integrations/README.md`, then that system's `INTEGRATION.md`
   - `Everstream/docs/AGENT_DOC_MANIFEST.md` — indexes everything Everstream, including
     live machine-readable specs
   - `Everagentic/DOCUMENTATION-MAP.md` — the Everagentic inventory. Read its §0 first: the
     root docs exist on one laptop with no git remote, the published artifacts are private
     to their owner, and the repo's workspace definitions are a seed copy that has diverged
     from what's actually running.
     These paths are on Michael's machine (`/Users/michaelthomson/Downloads/All_Coding_Projects_NEW/…`).
     If you can't read them, say so and ask — don't substitute a guess.
4. **Prove configuration with a read.** Everstream: `listTools()`. Everagentic: `status()`
   then `getWorkspaceManifest()`. Both work with writes off. An empty Everstream tool list
   is not an error — it means that account holds no module with tools.
5. **Fill in the shapes.** `invokeTool<TInput, TOutput>`, `runJourney<TRequest, TResponse>`
   and the journey bodies are deliberately open. Define them from the tool's own
   `inputSchema` / `outputSchema` or from `GET /api/tools/openapi.json` — never from a
   response you saw once.
6. **Write your own route or service.** Copy `routes.example.ts` into `src/routes/`, mount
   it in `app.ts`, and update `tests/integrations.test.ts` in the same commit — it asserts
   the scaffold is unimported, on purpose, so that mounting it is a visible decision.
7. **Run the gates**, and keep the response envelope: every route returns
   `successResponse` / `errorResponse` like the rest of the app.

---

## What to say to a non-technical owner

They don't need the word "Everagentic" unless they used it first. If they did:

```
That connects your app to your existing system rather than storing a
second copy of the same information. I've set it up to read only — it
can look things up, but it can't change anything over there unless you
tell me to switch that on.
```

If they ask for a write, say what it touches and get a yes for that specific thing:

```
That would change data in the shared system, not just in your app —
other things read from it. Want me to turn writing on for this one job?
```

Never show them an `UnsafeOperationError`. It's a decision prompt, not an error.
