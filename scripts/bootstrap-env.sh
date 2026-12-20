#!/usr/bin/env bash
#
# Write the shared secrets into the three service env files.
#
#   ./scripts/bootstrap-env.sh
#
# Each service keeps its own file — frontend/.env, backend/.env, agent/.env — and
# the values that more than one service needs are written into each of them, with
# the SAME value. They are generated once per run, so the copies cannot disagree
# at the moment they are created.
#
# This script writes secrets and comments. Nothing else. Everything else —
# buckets, model keys, URLs, ports — goes below the marker in each file, by hand.
#
# Safe to re-run. A key that already holds a real value is never overwritten, and
# a value already present in one file is reused for the others rather than
# replaced, so the copies converge instead of drifting. Only placeholders and
# empty values are filled in.
#
# The one rule worth knowing: JWT_SECRET is the key report passcodes are
# encrypted with. Change it and every report link already shared stops opening,
# permanently. Generate it once; copy it, don't regenerate it.

set -euo pipefail

cd "$(dirname "$0")/.."
ROOT="$(pwd -P)"

# ---------------------------------------------------------------------------
# Adopt the values the backend is already using, when it can tell us.
# ---------------------------------------------------------------------------
# Outside production the backend invents a JWT_SECRET from its own working
# directory, and derives the agent secret from that. Those are the values the
# local database was written under, so pin them rather than minting new ones —
# otherwise anything already encrypted locally stops being readable.
#
# Asked of the backend's own config module rather than reimplemented here: two
# copies of a hashing rule is how they drift. On a fresh server there is no
# backend to ask, and the fallback below generates fresh random values instead.
ADOPTED_JWT=""
ADOPTED_AGENT=""
if [ -d backend/node_modules ]; then
  printf "import { env, agentSharedSecret } from './src/config/env.js';\nconsole.log(env.JWT_SECRET + ' ' + agentSharedSecret());\n" \
    >backend/.bootstrap-probe.ts
  probe="$(cd backend && LOG_LEVEL=fatal npx tsx .bootstrap-probe.ts 2>/dev/null | tail -1 || true)"
  rm -f backend/.bootstrap-probe.ts
  ADOPTED_JWT="$(printf '%s' "$probe" | awk '{print $1}')"
  ADOPTED_AGENT="$(printf '%s' "$probe" | awk '{print $2}')"
fi

# Hex rather than base64: no '@', ':', '/' or '+' to be misread by anything
# these values get pasted into.
gen() { openssl rand -hex 32; }

JWT_SECRET_VALUE="${ADOPTED_JWT:-$(gen)}"
AGENT_SHARED_SECRET_VALUE="${ADOPTED_AGENT:-$(gen)}"
BETTER_AUTH_SECRET_VALUE="$(gen)"

export JWT_SECRET_VALUE AGENT_SHARED_SECRET_VALUE BETTER_AUTH_SECRET_VALUE ROOT
export ADOPTED="${ADOPTED_JWT:+yes}"

python3 - <<'PY'
import os, pathlib, re

ROOT = pathlib.Path(os.environ['ROOT'])
BEGIN = '# >>> bootstrap-env: shared secrets >>>'
END = '# <<< bootstrap-env <<<'
TAIL = '# --- everything else below, by hand ---------------------------------------'

values = {
    'JWT_SECRET': os.environ['JWT_SECRET_VALUE'],
    'AGENT_SHARED_SECRET': os.environ['AGENT_SHARED_SECRET_VALUE'],
    'BETTER_AUTH_SECRET': os.environ['BETTER_AUTH_SECRET_VALUE'],
}

NOTES = {
    'JWT_SECRET': [
        'Also the key report passcodes are encrypted with, not just session',
        'signing. Change it and every report link already shared stops',
        'opening, permanently. Copy this value between machines; never',
        'regenerate it.',
    ],
    'AGENT_SHARED_SECRET': [
        'Signs every backend -> agent call. The copy in backend/.env and the',
        'copy in agent/.env must stay byte-identical, or every question comes',
        'back as AGENT_AUTH_FAILED.',
    ],
    'BETTER_AUTH_SECRET': [
        'Better Auth session signing. Changing it logs everyone out.',
    ],
}

# Which secrets each service actually reads.
FILES = {
    'frontend/.env': {
        'keys': [],
        'intro': [
            'No secrets here, and none can be added.',
            '',
            'Vite only exposes variables beginning with VITE_, and it inlines them',
            'into the JavaScript bundle that ships to the browser. Anything written',
            'here is readable by anyone who opens devtools, so it is public by',
            'definition. Put the API base URL and similar below; put nothing that',
            'would matter if it were printed on the front page.',
        ],
    },
    'backend/.env': {
        'keys': ['JWT_SECRET', 'BETTER_AUTH_SECRET', 'AGENT_SHARED_SECRET'],
        'intro': [
            'Secrets the API needs.',
            '',
            'AGENT_SHARED_SECRET is duplicated into agent/.env and the two copies',
            'must match exactly.',
            '',
            'The database credentials are not here: they are already inside',
            'MONGODB_URI below, which is the single place they live.',
        ],
    },
    'agent/.env': {
        'keys': ['AGENT_SHARED_SECRET'],
        'intro': [
            'The one secret the agent shares with the API.',
            '',
            'Model keys (OPENAI_API_KEY / ANTHROPIC_API_KEY) are the agent\'s alone',
            'and are not written here — add them below.',
        ],
    },
}

PLACEHOLDER = re.compile(r'replace|changeme|^$', re.I)


def existing_value(text, key):
    """A real value already set for `key`, or None."""
    m = re.search(rf'^{re.escape(key)}=(.*)$', text, re.M)
    if not m:
        return None
    v = m.group(1).strip()
    return None if (not v or PLACEHOLDER.match(v)) else v


# First pass: adopt anything already set, so the files converge on one value.
for rel in FILES:
    p = ROOT / rel
    if not p.exists():
        continue
    text = p.read_text()
    for key in FILES[rel]['keys']:
        found = existing_value(text, key)
        if found:
            values[key] = found


def block(rel):
    spec = FILES[rel]
    lines = [BEGIN, '#']
    for line in spec['intro']:
        lines.append(f'# {line}' if line else '#')
    lines.append('#')
    lines.append('# Written by scripts/bootstrap-env.sh. Re-running never overwrites a')
    lines.append('# value that is already set.')
    lines.append(END)
    for key in spec['keys']:
        lines.append('')
        for note in NOTES[key]:
            lines.append(f'# {note}')
        lines.append(f'{key}={values[key]}')
    lines.append('')
    lines.append(TAIL)
    return '\n'.join(lines) + '\n'


written, kept = [], []
for rel, spec in FILES.items():
    p = ROOT / rel
    p.parent.mkdir(parents=True, exist_ok=True)
    old = p.read_text() if p.exists() else ''

    if BEGIN in old:
        # Replace only the managed block; whatever the user put after TAIL stays.
        head, _, rest = old.partition(BEGIN)
        _, _, after = rest.partition(TAIL)
        new = head + block(rel).rstrip('\n') + after
        kept.append(rel)
    else:
        # Fresh block on top; any pre-existing content is preserved beneath it,
        # and its own copies of these keys are commented out so there is exactly
        # one definition of each and the later one cannot silently win.
        body = old
        for key in spec['keys']:
            body = re.sub(
                rf'^({re.escape(key)}=.*)$',
                r'# \1   # superseded by the block above',
                body,
                flags=re.M,
            )
        new = block(rel) + ('\n' + body.lstrip('\n') if body.strip() else '')
        written.append(rel)

    p.write_text(new)

print(('Created block in: ' + ', '.join(written)) if written else '', end='')
print(('\nRefreshed block in: ' + ', '.join(kept)) if kept else '')
PY

echo
if [ -n "${ADOPTED_JWT:-}" ]; then
  echo "JWT_SECRET and AGENT_SHARED_SECRET were adopted from what this backend is"
  echo "already using, so nothing encrypted locally becomes unreadable."
else
  echo "No backend build found to ask, so fresh random secrets were generated."
fi
echo
echo "Next: add the rest of each service's settings below the marker line in"
echo "frontend/.env, backend/.env and agent/.env."
echo
echo "Back these files up. JWT_SECRET cannot be recovered, and without it every"
echo "report passcode ever issued stops working."
