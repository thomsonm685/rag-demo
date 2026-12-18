"""RAG search over the SEC filing corpus — the agent's one tool.

Two changes from the first draft:

  * it imports the real store. `embeddings.embedding` is a commented-out file, so
    `from agent.embeddings.embedding import vector_store` could never have resolved —
    there is no `agent` package, and no `vector_store` defined in that module.
  * every hit records its citation. Returning only page text means the model has to
    invent a source; the filing's ticker, form, date and SEC URL now ride along with the
    text and are also collected for the API response.
"""

from __future__ import annotations

import logging
from contextvars import ContextVar
from typing import Any

from langchain_core.tools import tool
from langchain_core.vectorstores import InMemoryVectorStore

from embeddings.vector_store import get_vector_store

logger = logging.getLogger(__name__)

# Citations retrieved while handling the current request. A ContextVar rather than a
# global so concurrent requests cannot read each other's sources.
# default=None, not [] — a mutable default is created once and shared by every context,
# which is exactly the cross-request leak the ContextVar is here to prevent.
_citations: ContextVar[list[dict[str, Any]] | None] = ContextVar("rag_citations", default=None)

MAX_SNIPPET_CHARS = 900


def start_capture() -> None:
    """Begin collecting citations for one request."""
    _citations.set([])


def captured() -> list[dict[str, Any]]:
    """The citations retrieved since `start_capture()`, newest search last."""
    return list(_citations.get() or [])


def _record(doc: Any, score: float) -> dict[str, Any]:
    meta = doc.metadata or {}
    return {
        "document_id": meta.get("document_id"),
        "company": meta.get("company"),
        "ticker": meta.get("ticker"),
        "form": meta.get("form"),
        "filing_date": meta.get("filing_date"),
        "quarter": meta.get("quarter"),
        "cik": meta.get("cik"),
        "url": meta.get("url"),
        "chunk_index": meta.get("chunk_index"),
        "score": round(float(score), 4),
        "snippet": doc.page_content[:MAX_SNIPPET_CHARS],
    }


@tool
def rag_search(query: str, limit: int = 10, ticker: str | None = None) -> str:
    """Search the SEC filing corpus (10-K and 10-Q) for passages matching the query.

    Args:
        query: What to look for, in plain language.
        limit: Maximum number of passages to return.
        ticker: Optional ticker symbol (e.g. AAPL) to restrict the search to one company.
    """
    store = get_vector_store()

    # Metadata filtering is what the per-chunk ticker stamp exists for — without it a
    # question about Apple can retrieve Tesla's revenue.
    #
    # The two stores want different shapes for the same idea, and getting it wrong is
    # silent: AmazonS3Vectors takes a dict, InMemoryVectorStore takes a predicate and
    # raises TypeError on a dict. An earlier version passed a dict to both and caught that
    # TypeError as "this store cannot filter", retrying unfiltered — so a TSLA-filtered
    # search against an AAPL-only store returned AAPL passages and the agent cited them as
    # Tesla's. Build the right shape per store instead of recovering from the wrong one.
    kwargs: dict[str, Any] = {"k": limit}
    if ticker:
        wanted = ticker.upper()
        kwargs["filter"] = (
            (lambda doc: doc.metadata.get("ticker") == wanted)
            if isinstance(store, InMemoryVectorStore)
            else {"ticker": wanted}
        )

    results = store.similarity_search_with_score(query, **kwargs)

    if not results:
        return "No matching passages found."

    collected = _citations.get()
    if collected is None:
        collected = []
    blocks: list[str] = []

    # Numbering continues across searches rather than restarting at 1. The agent is told
    # to search again when a result set is thin, and `collected` accumulates — so a second
    # search labelled from 1 would hand the model markers that point at the *first*
    # search's passages, and every citation after the first search would be wrong.
    for position, (doc, score) in enumerate(results, start=len(collected) + 1):
        citation = _record(doc, score)
        collected.append(citation)
        source = " ".join(
            str(part)
            for part in (citation["ticker"], citation["form"], citation["filing_date"])
            if part
        )
        blocks.append(
            f"[{position}] {source or citation['document_id'] or 'unknown source'} "
            f"(relevance {citation['score']})\n"
            f"{citation['snippet']}\n"
            f"Source: {citation['url'] or 'n/a'}"
        )

    _citations.set(collected)
    logger.info("rag_search('%s', ticker=%s) -> %d passages", query, ticker, len(results))
    return "\n\n".join(blocks)
