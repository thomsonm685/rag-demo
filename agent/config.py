"""Environment for the agent process.

Importing this module loads `agent/.env` exactly once. Every entry point — the API, the
manual ingest, the agent module — imports from here rather than calling `load_dotenv()`
itself, so there is one answer to "where did this value come from".

Values are read lazily through functions rather than captured as module constants, so a
test can monkeypatch `os.environ` without re-importing.
"""

from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

AGENT_DIR = Path(__file__).resolve().parent
DATA_DIR = AGENT_DIR / "data"

# override=False: a real environment variable (Docker, CI, the shell) always beats the
# file, which is what makes the same code work in a container with no .env present.
load_dotenv(AGENT_DIR / ".env", override=False)


def _get(name: str, default: str | None = None) -> str | None:
    value = os.environ.get(name)
    return value.strip() if value and value.strip() else default


def require(name: str) -> str:
    """Fetch a variable or fail with a message that says what to do about it."""
    value = _get(name)
    if not value:
        raise RuntimeError(
            f"{name} is not set. Add it to agent/.env (see the agent block in the repo's "
            f".env.example), or pass it into the container's environment."
        )
    return value


def agent_shared_secret() -> str | None:
    """Secret shared with the Node backend. Unset means the API refuses every call."""
    return _get("AGENT_SHARED_SECRET")


def port() -> int:
    """Port the API listens on."""
    return int(_get("PORT", "8000"))


# --- Model -----------------------------------------------------------------------
def anthropic_api_key() -> str:
    return require("ANTHROPIC_API_KEY")


def agent_model() -> str:
    return _get("AGENT_MODEL", "anthropic:claude-sonnet-5")


# --- Embeddings / vector store ---------------------------------------------------
def embedding_model() -> str:
    return _get("EMBEDDING_MODEL", "mukaj/fin-mpnet-base")


def s3_vector_bucket() -> str | None:
    """Naming a bucket is what switches the vector store from in-memory to S3."""
    return _get("S3_VECTOR_BUCKET")


def document_bucket() -> str | None:
    """Plain-S3 bucket holding the original documents, keyed `documents/<slug>`.

    Separate from the vector bucket: one holds embeddings, the other the files
    themselves. Returns None when unset so an import never fails on a missing value.
    """
    return _get("AWS_S3_BUCKET")


def s3_vector_index() -> str:
    return _get("S3_VECTOR_INDEX", "sec-filings")


def aws_region() -> str:
    # AWS_DEFAULT_REGION is what the AWS CLI/boto3 use; AWS_REGION is what the compose
    # file passes. Accept either so the two never disagree silently.
    return _get("AWS_REGION") or _get("AWS_DEFAULT_REGION") or "us-east-1"


# --- Chunking --------------------------------------------------------------------
def chunk_size() -> int:
    return int(_get("CHUNK_SIZE", "1000"))


def chunk_overlap() -> int:
    return int(_get("CHUNK_OVERLAP", "200"))


def embed_batch_size() -> int:
    """Documents per `add_documents` call during a bulk ingest."""
    return int(_get("EMBED_BATCH_SIZE", "256"))
