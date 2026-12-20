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
# One variable chooses the provider and the model: AGENT_MODEL is a LangChain model
# identifier, `provider:model`. Everything downstream — both agents, the streaming path,
# the tools — is provider-agnostic, so this is genuinely the only switch.
#
#   AGENT_MODEL=anthropic:claude-sonnet-5
#   AGENT_MODEL=openai:gpt-5
#
# Note what does NOT change with it: embeddings are a local HuggingFace model, so the
# vector store is unaffected and switching providers never means re-ingesting the corpus.
PROVIDER_KEYS = {
    "anthropic": "ANTHROPIC_API_KEY",
    "openai": "OPENAI_API_KEY",
}


def agent_model() -> str:
    # Default provider is OpenAI. Either works — see PROVIDER_KEYS above — and switching
    # is this one variable, with no re-ingest, because embeddings are a separate local
    # model that does not change with it.
    return _get("AGENT_MODEL", "openai:gpt-5.5")


def model_provider() -> str | None:
    """The provider half of AGENT_MODEL, or an inference from the model name.

    Returns None when neither works, in which case the key check is skipped and
    `init_chat_model` is left to raise its own, more specific error.
    """
    model = agent_model()
    if ":" in model:
        return model.split(":", 1)[0].strip().lower()

    # No prefix is legal — init_chat_model infers from well-known names — so infer the
    # same way rather than refusing to check the key at all.
    name = model.strip().lower()
    if name.startswith("claude"):
        return "anthropic"
    if name.startswith(("gpt-", "o1", "o3", "o4")):
        return "openai"
    return None


def require_model_key() -> None:
    """Fail early, and name the key the configured provider actually needs.

    Called before an agent is built. Without it a missing key surfaces from inside the
    provider SDK partway through a request — after the user has waited — and names
    whatever the SDK happens to call it.

    The previous version required ANTHROPIC_API_KEY unconditionally, which meant an
    OpenAI-configured deployment could not start a request at all.
    """
    provider = model_provider()
    if provider is None:
        return

    key = PROVIDER_KEYS.get(provider)
    if key is None:
        # A provider we have no opinion about. init_chat_model may still support it, and
        # refusing here would make this function the thing standing in the way.
        return

    if not _get(key):
        raise RuntimeError(
            f"{key} is not set, and AGENT_MODEL is {agent_model()!r}. "
            f"Add {key} to agent/.env, or point AGENT_MODEL at a provider you have a key for."
        )


def anthropic_api_key() -> str:
    """Kept for callers that specifically need Anthropic. Prefer `require_model_key()`."""
    return require("ANTHROPIC_API_KEY")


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


# --- Tracing ---------------------------------------------------------------------
# The LangSmith SDK reads LANGSMITH_TRACING / LANGSMITH_API_KEY / LANGSMITH_PROJECT from
# the environment itself, so nothing here switches tracing on — dotenv has already done
# that by the time the agent is built. These exist so the API can *report* whether a run
# was traced, and under which project, without a second source of truth for the names.


def tracing_enabled() -> bool:
    """True when LangSmith is recording. The SDK treats only the literal 'true' as on."""
    return (_get("LANGSMITH_TRACING") or "").lower() == "true"


def langsmith_project() -> str:
    return _get("LANGSMITH_PROJECT", "sec-rag")
