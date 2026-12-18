"""The ticker filter must actually filter.

This exists because of a silent failure, not a crash. `AmazonS3Vectors` takes a dict
filter and `InMemoryVectorStore` takes a predicate; passing a dict to the latter raises
TypeError, and an earlier version caught that as "this store cannot filter" and retried
unfiltered. A TSLA-scoped question then returned AAPL passages, and the agent cited them
as Tesla's — a wrong answer delivered confidently, which is the worst shape of bug this
system can have.

Fake embeddings keep it offline: the filter is metadata logic and does not need the real
model, so the suite stays runnable with no network and no 400MB download.
"""

from __future__ import annotations

import pytest
from langchain_core.documents import Document
from langchain_core.embeddings import FakeEmbeddings
from langchain_core.vectorstores import InMemoryVectorStore

import tools.rag_search as rag


@pytest.fixture
def two_company_store(monkeypatch: pytest.MonkeyPatch) -> InMemoryVectorStore:
    store = InMemoryVectorStore(embedding=FakeEmbeddings(size=32))
    store.add_documents(
        [
            Document(
                id="AAPL:0",
                page_content="[AAPL] Total net sales increased 8%.",
                metadata={"ticker": "AAPL", "form": "10-K", "filing_date": "2022-10-28"},
            ),
            Document(
                id="TSLA:0",
                page_content="[TSLA] Automotive revenues grew.",
                metadata={"ticker": "TSLA", "form": "10-Q", "filing_date": "2025-10-23"},
            ),
        ]
    )
    monkeypatch.setattr(rag, "get_vector_store", lambda: store)
    return store


def _tickers(citations: list[dict]) -> set[str]:
    return {c["ticker"] for c in citations}


def test_filter_restricts_to_one_company(two_company_store: InMemoryVectorStore) -> None:
    rag.start_capture()
    rag.rag_search.invoke({"query": "revenue", "limit": 5, "ticker": "AAPL"})
    assert _tickers(rag.captured()) == {"AAPL"}


def test_filter_is_case_insensitive(two_company_store: InMemoryVectorStore) -> None:
    # The agent is prompted with plain-language tickers; "aapl" must not silently miss.
    rag.start_capture()
    rag.rag_search.invoke({"query": "revenue", "limit": 5, "ticker": "aapl"})
    assert _tickers(rag.captured()) == {"AAPL"}


def test_filter_for_an_absent_company_returns_nothing(
    two_company_store: InMemoryVectorStore,
) -> None:
    # The regression: this used to fall back to an unfiltered search and return AAPL.
    rag.start_capture()
    result = rag.rag_search.invoke({"query": "revenue", "limit": 5, "ticker": "NVDA"})
    assert rag.captured() == []
    assert "No matching passages found." in result


def test_no_filter_searches_everything(two_company_store: InMemoryVectorStore) -> None:
    rag.start_capture()
    rag.rag_search.invoke({"query": "revenue", "limit": 5})
    assert _tickers(rag.captured()) == {"AAPL", "TSLA"}


def test_citations_carry_the_fields_an_answer_must_cite(
    two_company_store: InMemoryVectorStore,
) -> None:
    rag.start_capture()
    rag.rag_search.invoke({"query": "revenue", "limit": 1, "ticker": "AAPL"})
    citation = rag.captured()[0]
    for field in ("ticker", "form", "filing_date", "score", "snippet"):
        assert citation[field] is not None, f"{field} missing from the citation"


def test_capture_is_isolated_between_requests(two_company_store: InMemoryVectorStore) -> None:
    rag.start_capture()
    rag.rag_search.invoke({"query": "revenue", "limit": 5})
    assert rag.captured()
    rag.start_capture()
    assert rag.captured() == []
