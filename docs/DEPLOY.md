# Deploying Filings

Everything runs on one host with `docker compose`: the React frontend, the Express
API, the Python agent, and a Caddy front door that terminates TLS and serves the
three presentation decks.

The database is **MongoDB Atlas**, named in full by `MONGODB_URI` in
`backend/.env`. There is no database container and no database state on the
droplet, which makes the host disposable: rebuild it and nothing is lost.

Each service reads its own env file, so a variable sits next to the service that
uses it:

| File            | Holds                                                                                                    |
| --------------- | -------------------------------------------------------------------------------------------------------- |
| `backend/.env`  | `MONGODB_URI`, `JWT_SECRET`, `BETTER_AUTH_SECRET`, `AGENT_SHARED_SECRET`, the document bucket, mail      |
| `agent/.env`    | the model key, the vector bucket, LangSmith, `AGENT_SHARED_SECRET`                                       |
| `frontend/.env` | build-time `VITE_*` only — never a secret, since Vite inlines them into the bundle the browser downloads |
| `.env` (root)   | `SITE_ADDRESS` and `PUBLIC_URL`, the two values that say where this deployment lives                     |

---

## Which host

**A DigitalOcean Droplet.** Of the four options considered, it is the only one that
fits the shape of this system without fighting it.

The constraints that decide it:

- The agent loads `fin-mpnet-base` (~400 MB) plus PyTorch into memory. That is a
  ~3 GB image and a slow first start.
- Report generation runs in-process for up to **ten minutes**.
- Chat answers stream as server-sent events — a long-lived, unbuffered connection.

A plain always-on VM satisfies all four by default. Nothing clever is required.

### Why not the other three

| Option             | Why not                                                                                                                                                                                                       |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Amazon Bedrock** | Not a hosting platform. It is a managed model-inference API — there is nowhere to run a container. It _can_ serve as the model behind `AGENT_MODEL`, but something else still has to host the three services. |
| **Cloudflare**     | Workers are V8 isolates: no Python, no PyTorch, no 3 GB image. Pages could serve the frontend and the decks, but the agent would still need a home elsewhere, so it is two deployments instead of one.        |
| **RunPod**         | Built for GPU batch work. This agent embeds on CPU and needs a persistent database and a stable hostname, which is the opposite of an ephemeral pod. You would pay for a GPU that never gets used.            |

### Size and region

**4 vCPU / 8 GB** is the right starting point — roughly $48/month on DigitalOcean.
Steady-state use is closer to 4 GB; the headroom is for bulk ingest, which is the
memory spike, and for building the agent image on the box.

> A 2 vCPU / 4 GB droplet will run the demo, but the agent image build is slow on
> it and a large ingest can run it out of memory.

**Pick the region closest to your S3 buckets.** Every search reads the S3 Vector
Bucket, so the round trip is on the path of every question asked. If the buckets
are in `us-east-1`, use `NYC3`. If you would rather have no cross-cloud hop at
all, the same compose file runs unchanged on an AWS EC2 `t3.large` in the bucket's
own region.

---

## First run

Six steps on a fresh droplet. Ubuntu 24.04, logged in as root.

### 1. Install Docker

```bash
curl -fsSL https://get.docker.com | sh
```

### 2. Point DNS at the box

Create an `A` record for your hostname pointing at the droplet's IP, **before**
the next steps. Caddy proves control of the domain over HTTP to get a certificate,
and that cannot work until DNS resolves.

```bash
dig +short filings.example.com   # must print the droplet's IP
```

### 3. Get the code and generate secrets

```bash
git clone <your-repo-url> filings && cd filings
cp .env.example .env
./scripts/bootstrap-env.sh
```

`bootstrap-env.sh` writes `JWT_SECRET`, `BETTER_AUTH_SECRET` and
`AGENT_SHARED_SECRET` into the service files that need them. Each value is
generated once per run and written identically everywhere it appears, so the two
copies of `AGENT_SHARED_SECRET` cannot disagree. It only fills values that are
empty or still a placeholder, so re-running never clobbers a live secret — and
where one file already holds a value, the others adopt it rather than minting a
new one.

It writes secrets and comments, nothing else. Everything else goes below the
`--- everything else below, by hand ---` marker in each file.

### 4. Fill in the rest by hand

| File           | Variable                                  | Value                                                  |
| -------------- | ----------------------------------------- | ------------------------------------------------------ |
| `.env`         | `SITE_ADDRESS`                            | `filings.example.com` — bare hostname, no scheme       |
| `.env`         | `PUBLIC_URL`                              | `https://filings.example.com` — same host, with scheme |
| `backend/.env` | `MONGODB_URI`                             | the full Atlas connection string, credentials included |
| `backend/.env` | `AWS_S3_BUCKET` + credentials             | the filing originals                                   |
| `agent/.env`   | `AGENT_MODEL`                             | `openai:gpt-5.5` or `anthropic:claude-sonnet-5`        |
| `agent/.env`   | `OPENAI_API_KEY` _or_ `ANTHROPIC_API_KEY` | whichever matches `AGENT_MODEL`                        |
| `agent/.env`   | `S3_VECTOR_BUCKET`, `S3_VECTOR_INDEX`     | the embedding store                                    |
| `agent/.env`   | `AWS_S3_BUCKET` + credentials             | **the same bucket the backend names**                  |

`SITE_ADDRESS` and `PUBLIC_URL` must name the same host. If they disagree,
sign-in appears to succeed and then immediately logs you out, because the cookie
is written for one origin and read from another.

`AWS_S3_BUCKET` appears in both service files and the two must match: the agent
writes each filing original to `documents/<id>` during ingest, and the backend
reads those same objects for the viewer. Different values is a silent failure —
the viewer simply finds nothing.

### 5. Start it

```bash
docker compose up -d --build
```

The first build takes 10–15 minutes, most of it PyTorch. Then the agent downloads
the embedding model before it answers anything — its healthcheck allows five
minutes for that. The rest of the app is usable in the meantime; only questions
and reports wait on the agent.

```bash
docker compose ps        # all services healthy?
docker compose logs -f   # watch it come up
```

### 6. Create the first account

Public sign-up is off by design, so accounts are made deliberately:

```bash
docker compose run --rm seed you@firm.com 'a-long-password' Jane Doe
```

Then open `https://filings.example.com` and sign in.

The decks are at `/decks/v1`, `/decks/v2` and `/decks/v3`.

---

## The one thing that must not change

`JWT_SECRET` is **not only** the session signing key. Report passcodes are
encrypted with a key derived from it:

```ts
// backend/src/models/Report.ts
const KEY = createHash('sha256').update(`report-passcode:${env.JWT_SECRET}`).digest();
```

Change that value and every passcode on every report already sent out becomes
permanently undecryptable. The documents survive; the links stop opening, and
nothing can recover them.

So: generate it once, **back `.env` up off the server**, and never let a deploy
process regenerate it. This is the single most important reason this stack is not
on a platform that mints fresh secrets on each deploy.

---

## Day two

```bash
# Update to the latest code
git pull && docker compose up -d --build

# Update just the decks — they are mounted from ./docs, not baked into an image
git pull

# Logs
docker compose logs -f backend
docker compose logs -f agent

# Restart one service after editing its env file
docker compose up -d backend
```

Database backups are Atlas's job, not this host's. Nothing here holds state
except the Caddy certificates and the agent's cached embedding model, and both
rebuild themselves.

What this host does hold that cannot be rebuilt is `backend/.env`. Back it up off
the server. An Atlas snapshot restored without the matching `JWT_SECRET` comes
back with every report passcode unreadable.

---

## What is exposed

Only Caddy publishes ports — `80`, `443`, and `443/udp` for HTTP/3. The API and
the agent are reachable only on the private compose network. The database is not
on this host at all; restrict access to it from the Atlas side, with an IP access
list naming the droplet.

If you want a firewall anyway:

```bash
ufw allow OpenSSH && ufw allow 80 && ufw allow 443 && ufw enable
```

---

## Troubleshooting

| Symptom                                                | Cause                                                                                                                                                                                             |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Caddy will not start, certificate errors               | DNS is not pointing at the box yet, or port 80 is blocked. Let's Encrypt rate-limits failures — fix DNS before retrying.                                                                          |
| Sign-in succeeds then immediately logs out             | `PUBLIC_URL` and `SITE_ADDRESS` name different hosts.                                                                                                                                             |
| Every question returns `AGENT_AUTH_FAILED`             | The `AGENT_SHARED_SECRET` in `backend/.env` and `agent/.env` have drifted apart. Re-run `./scripts/bootstrap-env.sh` — it reuses whichever value already exists rather than generating a new one. |
| Backend exits on boot naming `MONGODB_URI`             | Atlas is refusing the connection, usually because the droplet's IP is not on the cluster's access list.                                                                                           |
| Agent restarts, logs name a missing key                | `AGENT_MODEL` and the key you set disagree — `openai:…` needs `OPENAI_API_KEY`, `anthropic:…` needs `ANTHROPIC_API_KEY`.                                                                          |
| Answers appear all at once instead of streaming        | Something is buffering `/api`. Check nothing was put in front of Caddy; the Caddyfile sets `flush_interval -1` and deliberately does not compress `/api`.                                         |
| Shared report link says link and passcode do not match | Expected for an unknown link, a revoked link, or a wrong code — the endpoint gives one answer for all three on purpose. If a link that used to work now fails for everyone, `JWT_SECRET` changed. |

### Validate config before starting

Both of these catch a typo without launching anything:

```bash
docker compose config >/dev/null && echo "compose OK"
docker compose run --rm --no-deps --entrypoint caddy caddy \
  validate --config /etc/caddy/Caddyfile
```
