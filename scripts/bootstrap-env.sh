#!/usr/bin/env bash
#
# Fill in the generated secrets in .env, once.
#
#   cp .env.example .env
#   ./scripts/bootstrap-env.sh
#
# Only fills values that are still empty or still the placeholder, so running it
# again is safe and never overwrites a live secret. That matters more than it
# looks: JWT_SECRET is the key report passcodes are encrypted with, so replacing
# it silently would break every link already shared.
#
# You still have to set by hand, in .env: SITE_ADDRESS, PUBLIC_URL, the model key,
# and the AWS values.

set -euo pipefail

cd "$(dirname "$0")/.."

ENV_FILE=.env

if [[ ! -f $ENV_FILE ]]; then
  echo "No .env found. Run:  cp .env.example .env" >&2
  exit 1
fi

# Hex, not base64: these go into a MongoDB connection URI, where '@', ':' and '/'
# change what the URI means.
gen() { openssl rand -hex "${1:-32}"; }

# A value counts as unset if it is missing, empty, or still says "replace".
needs_value() {
  local key=$1 line
  line=$(grep -E "^${key}=" "$ENV_FILE" || true)
  [[ -z $line ]] && return 0
  local value=${line#*=}
  [[ -z $value || $value == *replace* ]]
}

set_value() {
  local key=$1 value=$2
  if grep -qE "^${key}=" "$ENV_FILE"; then
    # A literal replacement, so a '/' or '&' in the value cannot corrupt the file.
    python3 - "$ENV_FILE" "$key" "$value" <<'PY'
import sys, pathlib
path, key, value = sys.argv[1], sys.argv[2], sys.argv[3]
p = pathlib.Path(path)
out = []
for line in p.read_text().splitlines(keepends=True):
    if line.split('=', 1)[0] == key:
        line = f"{key}={value}\n"
    out.append(line)
p.write_text(''.join(out))
PY
  else
    printf '%s=%s\n' "$key" "$value" >>"$ENV_FILE"
  fi
}

generated=()
for key in JWT_SECRET BETTER_AUTH_SECRET AGENT_SHARED_SECRET MONGO_PASSWORD; do
  if needs_value "$key"; then
    set_value "$key" "$(gen 32)"
    generated+=("$key")
  fi
done

if [[ ${#generated[@]} -eq 0 ]]; then
  echo "Nothing to do — every secret in .env is already set."
else
  printf 'Generated: %s\n' "${generated[*]}"
fi

echo
echo "Back up .env now, somewhere you will still have it in a year."
echo
echo "JWT_SECRET is the key report passcodes are encrypted with. If it is lost or"
echo "changed, every report link already shared stops opening, permanently."
echo
echo "Still to fill in by hand:"
for key in SITE_ADDRESS PUBLIC_URL OPENAI_API_KEY S3_VECTOR_BUCKET AWS_S3_BUCKET; do
  if needs_value "$key"; then
    echo "  - $key"
  fi
done
