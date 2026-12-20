"""The passage count the caller asked for must actually reach the tool.

`references` travels from an HTTP field to a sync function several frames down, through
LangGraph's runtime rather than an argument. That is a long way to go silently wrong: if
the runtime is not reachable the tool falls back to its default, returns ten passages, and
nothing anywhere raises. The slider would simply do nothing.

So these tests cover both halves — the resolution rules on their own, and the delivery
mechanism through a real compiled graph. The graph here holds no model: proving the
context arrives needs no tokens, no key and no network.
"""

from __future__ import annotations

import pytest
from langchain_core.documents import Document
from langchain_core.embeddings import FakeEmbeddings
from langchain_core.vectorstores import InMemoryVectorStore
from langgraph.graph import END, START, StateGraph
from typing_extensions import TypedDict

import tools.rag_search as rag


@pytest.fixture
def store(monkeypatch: pytest.MonkeyPatch) -> InMemoryVectorStore:
    """Sixty passages, so a limit of fifty is a real cut rather than everything."""
    vector_store = InMemoryVectorStore(embedding=FakeEmbeddings(size=32))
    vector_store.add_documents(
        [
            Document(
                id=f"AAPL:{i}",
                page_content=f"[AAPL] Passage {i} about revenue.",
                metadata={"ticker": "AAPL", "form": "10-K", "filing_date": "2022-10-28"},
            )
            for i in range(60)
        ]
    )
    monkeypatch.setattr(rag, "get_vector_store", lambda: vector_store)
    return vector_store


# --- the rules, in isolation -------------------------------------------------------


def test_outside_a_graph_there_is_no_runtime_and_that_is_fine() -> None:
    # /search invokes the tool directly with no graph around it. Raising here would take
    # that endpoint down rather than fall back.
    assert rag._requested_references() is None


def test_an_explicit_argument_is_honoured_when_it_asks_for_fewer() -> None:
    assert rag._resolve_limit(7) == 7


def test_with_nothing_set_it_uses_the_default() -> None:
    assert rag._resolve_limit(None) == rag.DEFAULT_REFERENCES


@pytest.mark.parametrize("asked", [0, -5, -1])
def test_a_nonsense_low_limit_floors_at_one(asked: int) -> None:
    # `limit` reaches this function from a language model, so it can be anything.
    assert rag._resolve_limit(asked) == rag.MIN_REFERENCES


def test_an_explicit_limit_outside_a_graph_is_honoured() -> None:
    # This is `/search`, whose own limit is validated 1-50 before it gets here. Capping it
    # at the default made a request for twelve passages quietly return ten.
    assert rag._resolve_limit(12) == 12


def test_an_absurd_limit_still_hits_the_hard_maximum() -> None:
    assert rag._resolve_limit(999) == rag.MAX_REFERENCES


def test_the_hard_maximum_holds_even_against_a_bad_ceiling(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # The HTTP layer validates 1-50, so this is the belt to that braces: a ceiling that
    # got past validation still cannot bill for a thousand passages.
    monkeypatch.setattr(rag, "_requested_references", lambda: 10_000)
    assert rag._resolve_limit(None) == rag.MAX_REFERENCES


# --- the delivery mechanism, through a real graph ----------------------------------


class _State(TypedDict):
    passages: int


def _graph():
    """A one-node graph that calls the tool exactly as the agent would."""

    def search(state: _State) -> _State:
        rag.rag_search.invoke({"query": "revenue"})
        return {"passages": len(rag.captured())}

    builder = StateGraph(_State, context_schema=rag.SearchContext)
    builder.add_node("search", search)
    builder.add_edge(START, "search")
    builder.add_edge("search", END)
    return builder.compile()


@pytest.mark.parametrize("references", [1, 3, 25, 50])
def test_the_callers_count_reaches_the_tool(store: InMemoryVectorStore, references: int) -> None:
    rag.start_capture()
    result = _graph().invoke({"passages": 0}, context=rag.SearchContext(references=references))
    assert result["passages"] == references


def test_the_context_is_a_ceiling_the_model_cannot_raise(store: InMemoryVectorStore) -> None:
    def search(state: _State) -> _State:
        # The model asking for forty when the person asked for five does not get forty.
        rag.rag_search.invoke({"query": "revenue", "limit": 40})
        return {"passages": len(rag.captured())}

    builder = StateGraph(_State, context_schema=rag.SearchContext)
    builder.add_node("search", search)
    builder.add_edge(START, "search")
    builder.add_edge("search", END)

    rag.start_capture()
    result = builder.compile().invoke({"passages": 0}, context=rag.SearchContext(references=5))
    assert result["passages"] == 5


def test_the_model_may_still_ask_for_fewer(store: InMemoryVectorStore) -> None:
    def search(state: _State) -> _State:
        rag.rag_search.invoke({"query": "revenue", "limit": 2})
        return {"passages": len(rag.captured())}

    builder = StateGraph(_State, context_schema=rag.SearchContext)
    builder.add_node("search", search)
    builder.add_edge(START, "search")
    builder.add_edge("search", END)

    rag.start_capture()
    result = builder.compile().invoke({"passages": 0}, context=rag.SearchContext(references=40))
    assert result["passages"] == 2


def test_citations_survive_the_graph_run(store: InMemoryVectorStore) -> None:
    # The capture handshake relies on in-place mutation of a list the handler seeded,
    # because the tool may run in a worker thread whose context is a copy. If that ever
    # stops holding, citations vanish silently and the answer cites nothing.
    rag.start_capture()
    _graph().invoke({"passages": 0}, context=rag.SearchContext(references=4))
    assert len(rag.captured()) == 4
