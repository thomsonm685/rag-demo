#!/usr/bin/env bash
#
# Start all three services for local testing.
#
#   npm run dev            # from the repo root
#
# Backend  http://localhost:3000   (starts MongoDB first via its own ensure-db)
# Frontend http://localhost:5173   (proxies /api to the backend)
# Agent    http://localhost:8000
#
# Ctrl-C stops all three. MongoDB is deliberately left running — see `npm run db:stop`
# in backend/ to bring it down.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd -P)"
cd "$ROOT"

# ---------------------------------------------------------------------------
# The shared secret
# ---------------------------------------------------------------------------
# Outside production the backend *derives* its agent secret from JWT_SECRET, so the agent
# has no way to know it and would reject every call with a 401 — which surfaces as a 502
# on /api/chat with nothing obviously wrong in either log.
#
# Rather than duplicating the derivation here (two copies of a hashing rule is how they
# drift), ask the backend's own env module for the answer and hand it to the agent. An
# explicit AGENT_SHARED_SECRET in the environment wins, as it must in production.
if [ -z "${AGENT_SHARED_SECRET:-}" ]; then
  echo "→ deriving the dev agent secret from the backend's config…"
  printf "import { agentSharedSecret } from './src/config/env.js';\nconsole.log(agentSharedSecret());\n" \
    > backend/.agent-secret.probe.ts
  AGENT_SHARED_SECRET="$(cd backend && LOG_LEVEL=fatal npx tsx .agent-secret.probe.ts 2>/dev/null | tail -1)"
  rm -f backend/.agent-secret.probe.ts

  if [ -z "$AGENT_SHARED_SECRET" ]; then
    echo "✖ Could not derive the agent secret. Set AGENT_SHARED_SECRET in backend/.env and agent/.env to the same value." >&2
    exit 1
  fi
fi
export AGENT_SHARED_SECRET

# ---------------------------------------------------------------------------
# Hugging Face
# ---------------------------------------------------------------------------
# These block the embedding-model download and are set by some shells/sandboxes. Unset
# for the children only; the parent shell is untouched.
unset HF_HUB_OFFLINE HF_DATASETS_OFFLINE || true

# ---------------------------------------------------------------------------
# Preflight: dependencies
# ---------------------------------------------------------------------------
[ -d backend/node_modules ]  || { echo "✖ backend/node_modules missing — run: cd backend && npm install" >&2; exit 1; }
[ -d frontend/node_modules ] || { echo "✖ frontend/node_modules missing — run: cd frontend && npm install" >&2; exit 1; }
[ -d agent/.venv ]           || { echo "✖ agent/.venv missing — run: cd agent && uv sync" >&2; exit 1; }

# ---------------------------------------------------------------------------
# Preflight: ports
# ---------------------------------------------------------------------------
# Refuse to start when a port is already taken, because the failure is otherwise silent
# and extremely convincing. Another MERN clone of this template on :3000 serves /health
# and the identical { success, error: { code: "NOT_FOUND" } } envelope, so every probe
# looks like a working backend that is merely missing your new routes. Node may also
# report "Server listening" for a port it did not really get, which puts the lie in the
# log too. Checking first is the only reliable moment.
BACKEND_PORT="${PORT:-3000}"
AGENT_PORT="${AGENT_PORT:-8000}"
export PORT="$BACKEND_PORT"
# The backend reaches the agent here; without this an overridden AGENT_PORT is ignored
# and every /api/chat call goes to a port nothing is listening on.
export AGENT_URL="${AGENT_URL:-http://localhost:$AGENT_PORT}"

port_owner() {
  # `|| true` is load-bearing: lsof exits 1 when nothing is listening, and under
  # `set -o pipefail` that failure propagates out of the command substitution and
  # `set -e` kills the script — so a *free* port would abort the launch.
  lsof -nP -iTCP:"$1" -sTCP:LISTEN 2>/dev/null | awk 'NR>1 {print $1" (pid "$2")"; exit}' || true
}

conflict=0
for entry in "$BACKEND_PORT:backend" "5173:frontend" "$AGENT_PORT:agent"; do
  port="${entry%%:*}"
  name="${entry##*:}"
  owner="$(port_owner "$port")"
  if [ -n "$owner" ]; then
    echo "✖ port $port ($name) is already in use by $owner" >&2
    conflict=1
  fi
done

if [ "$conflict" -ne 0 ]; then
  cat >&2 <<'MSG'

Stop whatever owns those ports and re-run, or point this stack elsewhere:

  PORT=3001 npm run dev          # backend  (also set VITE_API_URL to match)
  AGENT_PORT=8001 npm run dev    # agent

To see what is holding one:  lsof -nP -iTCP:3000 -sTCP:LISTEN
MSG
  exit 1
fi

echo "→ backend  :$BACKEND_PORT   frontend :5173   agent :$AGENT_PORT"
echo "→ Ctrl-C stops all three (MongoDB keeps running: 'cd backend && npm run db:stop')"
echo

# --kill-others means one crash takes the set down, instead of leaving two services up
# pointing at a third that is gone.
exec npx concurrently \
  --kill-others \
  --prefix "[{name}]" \
  --names "backend,frontend,agent" \
  --prefix-colors "cyan,magenta,yellow" \
  "cd backend  && npm run dev" \
  "cd frontend && npm run dev" \
  "cd agent    && ./.venv/bin/python -m uvicorn main:app --reload --port $AGENT_PORT"
