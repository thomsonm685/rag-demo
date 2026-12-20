# agent

The Python half of the system. Every model call in this repository happens here — the
Node backend holds no model SDK and no model key, and reaches this service over HTTP.

```bash
uv sync
uv run uvicorn main:app --reload --port 8000
```

---

## The API

Every route except `/health` requires a signed request. Unsigned calls are rejected
before any handler runs.

| Route               | Does                                                                                                    |
| ------------------- | ------------------------------------------------------------------------------------------------------- |
| `GET /health`       | Liveness. The only unsigned route, and what the container healthcheck calls.                            |
| `POST /chat`        | One question, one answer, with citations. Buffered.                                                     |
| `POST /chat/stream` | The same work as server-sent events: `start`, `step`, `token`, `citations`, `metrics`, `done`, `error`. |
| `POST /report`      | Writes a standalone HTML report over whole filings. Minutes, not seconds.                               |
| `POST /search`      | Retrieval only — no model call, no tokens spent. Useful for judging relevance.                          |
| `POST /upload`      | Ingest: parse the SEC header, chunk, embed, write vectors and the original.                             |

### Request signing

`backend/src/agent/client.ts` and `auth.py` share one secret and one rule:

```
hmac_sha256(AGENT_SHARED_SECRET, "<unix-ts>:<METHOD>:<path>")
```

Compared with `hmac.compare_digest`, inside a 300-second window. The two processes must
carry byte-identical values for `AGENT_SHARED_SECRET` — `scripts/bootstrap-env.sh` at the
repo root writes both copies from one generated value. When they disagree, every call
returns 401 and the backend surfaces it as `AGENT_AUTH_FAILED`.

---

## Choosing the model

One variable picks the provider and the model:

```
AGENT_MODEL=openai:gpt-5.5             # needs OPENAI_API_KEY
AGENT_MODEL=anthropic:claude-sonnet-5  # needs ANTHROPIC_API_KEY
```

Both SDKs are installed, so switching provider is an env change and a restart — not a
rebuild. `config.require_model_key()` checks that the key matching `AGENT_MODEL` is
actually present and names the missing one rather than failing deep inside the SDK.

Defaults to OpenAI.

---

## Retrieval

`tools/rag_search.py` is the model's tool. It returns passages, each carrying the company,
form, filing date and EDGAR link, so an answer can cite the sentence it came from rather
than the document.

Two per-request controls arrive through LangGraph's runtime context rather than through
the tool signature, because they belong to the caller and not to the model:

- **`references`** — how many passages a search returns, 1–50. Acts as a ceiling: the model
  may ask for fewer, never more.
- **`depth`** — `brief` / `standard` / `deep`. Changes both the answer length and how hard
  the agent is told to search. One cached graph is built per depth.

`tools/fetch_documents_by_ids.py` is the report agent's tool and does the opposite job: it
returns **whole filings** by id, up to 8 at a time and 60,000 characters each, labelled and
with unfetchable ids named explicitly — the prompt forbids implying a document was read
when it was not, and a silent empty string would make that impossible to honour.

---

## Layout

| Path                       | Holds                                                         |
| -------------------------- | ------------------------------------------------------------- |
| `main.py`                  | FastAPI app, request/response models, the six routes          |
| `auth.py`                  | HMAC verification                                             |
| `config.py`                | Every environment read, in one place, each behind an accessor |
| `streaming.py`             | The SSE generator: event framing, step narration, timing      |
| `agents/investment_agent/` | The question-answering agent                                  |
| `agents/report_agent/`     | The report writer — emits semantic HTML, no CSS, no fence     |
| `tools/`                   | `rag_search`, `fetch_documents_by_ids`                        |
| `embeddings/`              | Chunking, the S3 Vector Bucket, the document store            |

---

## Environment

Lives in `agent/.env`, not in `backend/.env`. See `agent/.env.example` for the full list.
The shared secret is written by `scripts/bootstrap-env.sh`; everything else is yours to
fill in.

Two buckets, and they are not interchangeable:

- **`S3_VECTOR_BUCKET`** — the embedding store. Every search reads it.
- **`AWS_S3_BUCKET`** — the filing originals, keyed `documents/<id>`. Ingest writes here,
  and **the Node backend reads the same bucket** for the document viewer. Both services
  must name the same one or the viewer finds nothing.

`EMBEDDING_MODEL` defaults to `mukaj/fin-mpnet-base`, which is trained on financial text.
Changing it after ingest invalidates the whole vector store — the existing vectors were
produced by the old model.

---

## Torch is pinned to the CPU wheel index

`sentence-transformers` pulls `torch`, and PyPI's default Linux x86-64 wheel is the CUDA
build: nineteen `nvidia-*` packages plus `triton`, about 2.4 GB of GPU libraries that
nothing here uses. `pyproject.toml` points torch at PyTorch's CPU index instead, which cuts
the download from ~3.5 GB to ~225 MB.

That is also why `torch` is listed in `[project.dependencies]` even though no module
imports it directly: **uv applies `[tool.uv.sources]` only to the project's own
dependencies**, not to transitive ones. Remove that line as redundant and the pin is
silently ignored and the CUDA build comes back.

---

## Tests

```bash
uv run pytest
```

`[tool.pytest.ini_options]` sets `pythonpath = ["."]` because the tests import `main`,
`config` and `tools.*` — modules at the project root rather than in an installed package.
Without it every test file fails to collect with `No module named 'main'`.
