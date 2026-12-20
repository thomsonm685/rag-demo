# Deploying Filings

Everything runs on one host with `docker compose`: the React frontend, the Express
API, the Python agent, MongoDB, and a Caddy front door that terminates TLS and
serves the three presentation decks.

---

## Which host

**A DigitalOcean Droplet.** Of the four options considered, it is the only one that
fits the shape of this system without fighting it.

The constraints that decide it:

- The agent loads `fin-mpnet-base` (~400 MB) plus PyTorch into memory. That is a
  ~3 GB image and a slow first start.
- Report generation runs in-process for up to **ten minutes**.
- Chat answers stream as server-sent events — a long-lived, unbuffered connection.
- MongoDB needs a disk that survives a restart.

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

`bootstrap-env.sh` fills in `JWT_SECRET`, `BETTER_AUTH_SECRET`,
`AGENT_SHARED_SECRET` and `MONGO_PASSWORD` with random hex. It only writes values
that are still empty or still a placeholder, so re-running it never clobbers a
live secret.

### 4. Fill in the rest of `.env` by hand

| Variable                                      | Value                                                     |
| --------------------------------------------- | --------------------------------------------------------- |
| `SITE_ADDRESS`                                | `filings.example.com` — bare hostname, no scheme          |
| `PUBLIC_URL`                                  | `https://filings.example.com` — same host, with scheme    |
| `OPENAI_API_KEY`                              | your key (or `ANTHROPIC_API_KEY`, matching `AGENT_MODEL`) |
| `S3_VECTOR_BUCKET`                            | the embedding store                                       |
| `AWS_S3_BUCKET`                               | the filing originals                                      |
| `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` | credentials that can read both                            |

`SITE_ADDRESS` and `PUBLIC_URL` must name the same host. If they disagree,
sign-in appears to succeed and then immediately logs you out, because the cookie
is written for one origin and read from another.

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

# Back up the database
docker compose exec -T mongo mongodump \
  --username "$MONGO_USER" --password "$MONGO_PASSWORD" \
  --authenticationDatabase admin --archive --gzip > backup-$(date +%F).gz
```

Back up `.env` with the database. A dump without the matching `JWT_SECRET` can be
restored, but every report passcode in it will be unreadable.

---

## What is exposed

Only Caddy publishes ports — `80`, `443`, and `443/udp` for HTTP/3. MongoDB, the
API and the agent are reachable only on the private compose network, so the
database is not exposed even if you never configure a firewall. `mongod` also runs
with authentication enabled.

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
| Every question returns `AGENT_AUTH_FAILED`             | `AGENT_SHARED_SECRET` differs between the two containers. It comes from one `.env` key, so this means something overrode it.                                                                      |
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
