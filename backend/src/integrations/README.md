# Everstream and Everagentic — optional, and off

**You almost certainly don't need this folder.** It is scaffolding for two specific
internal platforms. If this app isn't one of the apps that talks to them, delete the whole
thing and nothing changes:

```bash
rm -rf backend/src/integrations
```

Nothing in the app imports it. No route is mounted, no client is constructed, no request is
made at boot. `npm run dev`, the tests and the build behave identically whether this folder
is here or not. The only other traces are a block of commented-out variables in
`backend/.env.example` and an optional block in `config/env.ts`, both inert when unset.

---

## The rule for AI agents working in this repo

Read this before touching anything here.

1. **Do not wire these up unless the person who owns the app asked for it, by name.** "This
   app could use Everstream" is not a reason. Scaffolding being present is not a reason.
2. **Do not set `EVERSTREAM_ALLOW_WRITES` or `EVERAGENTIC_ALLOW_WRITES`.** They default to
   false. Turning one on is the owner's decision, and it is not reversible after the fact —
   a write has already landed.
3. **Do not pass `confirmDestructive`.** It exists so a human can approve one specific
   call. An agent approving its own destructive call is the exact failure the flag is there
   to prevent.
4. **Do not route around `safety.ts`** with a direct `fetch`. If the guard refuses
   something, say so and ask, rather than finding a way through.
5. **Do not call the Everagentic admin API at all.** It edits agent definitions that are
   live for everyone in that workspace.

Both systems are shared production infrastructure with real users and real data upstream.
A mistake here is not a bug in this app — it's a mistake in somebody else's system, and
this app may not even be the thing that notices.

---

## What's here

| File                  | What it is                                                                                                                                 |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `safety.ts`           | The guard. Classifies an operation `read` / `write` / `destructive` and refuses anything not provably safe. Unknown verbs count as writes. |
| `http.ts`             | One JSON request with a timeout, and both platforms' error envelopes mapped to `IntegrationHttpError`. No retries, on purpose.             |
| `everstream/`         | Client for Everstream's tool gateway, plus the "Sign in with Everstream" redirect flow. See `everstream/INTEGRATION.md`.                   |
| `everagentic/`        | Client for Everagentic's agent/journey invoke API. See `everagentic/INTEGRATION.md`.                                                       |
| `*/routes.example.ts` | Example Express routes, **not mounted**. Typechecked so they can't rot; excluded from `dist`.                                              |

Everything is typed, documented and dormant. What it is not: verified against a live
server. Nobody has run these calls from this template. Treat the first call you make as the
integration test.

---

## Turning one on

1. **Get the owner's explicit go-ahead.** Which system, which tools, read or write.
2. **Get a credential.** Everstream: an account JWT, or the per-user `/connect` flow.
   Everagentic: the invoke API key. Neither is in this repo and neither should be committed.
3. **Get the base URL** for the environment you're allowed to use. Point at a non-production
   host if one exists.
4. **Read the integration doc** for that system — the one in its folder — and the upstream
   docs it points at. The manifests are the ground truth:
   - Everstream: `Everstream/docs/AGENT_DOC_MANIFEST.md`
   - Everagentic: `Everagentic/DOCUMENTATION-MAP.md`
5. **Read before you write.** Discovery is read-only: list the tools, fetch the manifest,
   check the schema of the thing you intend to call. Then decide.
6. **Adjust the calls.** The clients cover the documented surface; journey shapes, module
   payloads and tool inputs are per-tool and are deliberately left open (`TInput`,
   `TRequest`). Fill them in from that tool's own schema, not from a guess.
7. **Write your own route or service.** Copy `routes.example.ts` as a starting point. Keep
   the integration behind your own module so the call sites are reviewable.

If step 1 hasn't happened, stop at step 1.

---

## Why writes are off by default

Everstream fronts other systems — athlete data, training plans, published reports. An
Everagentic run can call tools that write through that gateway. So from this app, one
innocuous-looking POST can:

- publish something to real users,
- overwrite a plan a coach edited by hand,
- mint a credential that can't be un-minted,
- or silently edit a live agent definition everyone in a workspace shares.

None of those are recoverable by deleting a row in this app's database. Hence: read freely,
write on purpose, and don't do the destructive ones from here at all.
