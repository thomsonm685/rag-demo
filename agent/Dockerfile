# Python agent — LangChain harness, retrieval, LangSmith tracing.
#
# Two stages so the runtime image carries the virtualenv but not uv, the lockfile or the
# build toolchain. Dependencies install before the source is copied, so editing a .py file
# does not re-resolve the dependency tree.

FROM python:3.13-slim AS deps
WORKDIR /app

# uv reads pyproject.toml + uv.lock and builds the environment at /app/.venv.
COPY --from=ghcr.io/astral-sh/uv:0.13 /uv /bin/uv

ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never

COPY pyproject.toml uv.lock ./

# --frozen fails loudly if uv.lock is out of date rather than silently resolving something
# different from what was tested. --no-install-project installs only the dependencies;
# the project itself is not a package that needs building here.
RUN uv sync --frozen --no-dev --no-install-project

FROM python:3.13-slim AS runtime
WORKDIR /app

ENV PATH="/app/.venv/bin:$PATH" \
    PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    # Sentence-transformers caches the embedding model here. Mount a volume at this path
    # or every container start re-downloads fin-mpnet-base (~400MB).
    HF_HOME=/app/.cache/huggingface

COPY --from=deps /app/.venv /app/.venv
COPY . .

# Non-root, and owning the cache dir so the model download has somewhere to land.
RUN useradd --create-home --uid 10001 agent \
    && mkdir -p "$HF_HOME" \
    && chown -R agent:agent /app
USER agent

EXPOSE 8000

# main.py is expected to expose `app` — the chat route and the health route.
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
