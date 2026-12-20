"""Server-sent events for POST /chat/stream.

The non-streaming `/chat` hands back one object after everything has finished. This turns
the same run into a commentary: which searches ran, what they found, the answer arriving a
word at a time, and what it all cost.

Why its own module rather than more of `main.py`: this is the only place in the agent that
knows about a wire format, and `main.py` is otherwise a thin layer of request models over
`get_agent()`. Keeping the framing here means the route stays four lines.

The event names and their payloads:

    start      one, first. model, depth, references, trace id.
    step       a search starting or finishing. `phase` says which.
    citations  passages, in the order the answer's [n] markers refer to.
    token      a fragment of the answer.
    metrics    timings and counts. Separate from `done` so partial telemetry
               never blocks completion.
    done       one, last, on success. Carries the full answer text.
    error      one, last, instead of `done`. The only error channel once the
               response has started, because the status line is long gone.

A reader that reaches end-of-stream without `done` or `error` has been truncated, and
should say so rather than treat a half answer as the whole one.
"""

from __future__ import annotations

import json
import logging
import time
import uuid
from collections.abc import AsyncIterator
from typing import Any

import config

logger = logging.getLogger(__name__)

# Token deltas arrive from every node that runs a model, and the tool node republishes the
# retrieved passages on the same channel — 900 characters of raw filing text that would
# stream straight into the answer. Only this node writes prose for the reader.
ANSWER_NODE = "model"

# Which tools are worth narrating. The agent's own retrieval is; the filesystem and
# planning tools deepagents injects are housekeeping and would read as noise.
NARRATED_TOOLS = {"rag_search"}

# deepagents sets 9_999, which is not a limit. Once headers are sent the backend's timeout
# can no longer return an error, so a looping agent would stream until something gives up.
RECURSION_LIMIT = 60


def sse(event: str, data: dict[str, Any]) -> str:
    """One SSE frame. `json.dumps` handles the newlines that would otherwise end it early."""
    return f"event: {event}\ndata: {json.dumps(data, default=str)}\n\n"


async def chat_events(
    messages: list[dict[str, str]],
    *,
    depth: str,
    references: int,
    thread_id: str | None,
) -> AsyncIterator[str]:
    """Run one question and narrate it as SSE frames."""
    # Imported here for the same reason the other routes do it: building the agent needs
    # ANTHROPIC_API_KEY, and a missing key should fail this request rather than the boot.
    from agents.investment_agent.main import get_agent
    from tools import rag_search as rag

    started = time.perf_counter()

    def elapsed_ms() -> int:
        return round((time.perf_counter() - started) * 1000)

    # Known before the first byte, so the client can link to the trace while the answer is
    # still being written rather than after it lands.
    run_id = str(uuid.uuid4())

    yield sse(
        "start",
        {
            "threadId": thread_id,
            "model": config.agent_model(),
            "depth": depth,
            "references": references,
            "traced": config.tracing_enabled(),
            "traceId": run_id,
            "project": config.langsmith_project() if config.tracing_enabled() else None,
        },
    )

    rag.start_capture()
    answer: list[str] = []
    sent_citations = 0
    searches = 0
    ttft_ms: int | None = None
    tool_started_at: dict[str, int] = {}

    # Retrieval time is the span during which *any* search was in flight, not the sum of
    # their durations. The agent fans out — two tickers get two concurrent searches — so
    # summing counts the same wall-clock twice and can report more retrieval than the
    # request took in total. The counter tracks the union: the clock runs while at least
    # one search is open.
    retrieval_ms = 0
    in_flight = 0
    retrieval_began_at = 0

    try:
        agent = get_agent(depth)

        async for mode, payload in agent.astream(
            {"messages": messages},
            config={"run_id": run_id, "recursion_limit": RECURSION_LIMIT},
            context=rag.SearchContext(references=references),
            stream_mode=["messages", "tools"],
            subgraphs=False,
        ):
            if mode == "tools":
                event = payload.get("event")
                call_id = payload.get("tool_call_id")

                # Only `tool-started` carries `tool_name`; the finish and error events
                # identify themselves by call id alone. Deciding what to narrate on the
                # start event and remembering the id is what keeps the pair together —
                # filtering each event on a name that is not there drops every finish.
                if event == "tool-started":
                    if payload.get("tool_name") not in NARRATED_TOOLS:
                        continue
                    searches += 1
                    tool_started_at[call_id] = elapsed_ms()
                    if in_flight == 0:
                        retrieval_began_at = elapsed_ms()
                    in_flight += 1
                    args = payload.get("input") or {}
                    yield sse(
                        "step",
                        {
                            "id": call_id,
                            "phase": "started",
                            "tool": payload.get("tool_name"),
                            # The tool's own arguments, not a prerendered sentence — the
                            # interface owns the wording.
                            "query": args.get("query"),
                            "ticker": args.get("ticker"),
                            "at": elapsed_ms(),
                        },
                    )

                elif event in {"tool-finished", "tool-error"} and call_id in tool_started_at:
                    at = elapsed_ms()
                    took = at - tool_started_at.pop(call_id)
                    in_flight -= 1
                    if in_flight == 0:
                        retrieval_ms += at - retrieval_began_at

                    # Citations accumulate in the capture list in the order the answer's
                    # [n] markers refer to. Emitting the new slice as each search finishes
                    # means a marker is already a working link by the time it is written.
                    collected = rag.captured()
                    fresh = collected[sent_citations:]
                    if fresh:
                        yield sse("citations", {"from": sent_citations, "citations": fresh})
                        sent_citations = len(collected)

                    yield sse(
                        "step",
                        {
                            "id": call_id,
                            "phase": "failed" if event == "tool-error" else "finished",
                            "passages": len(fresh),
                            "at": at,
                            "ms": took,
                        },
                    )

            elif mode == "messages":
                chunk, meta = payload
                if meta.get("langgraph_node") != ANSWER_NODE:
                    continue
                # `.text` joins only text blocks, so extended thinking never reaches the
                # browser — the streaming equivalent of main.text_of().
                text = chunk.text
                if not text:
                    continue
                if ttft_ms is None:
                    ttft_ms = elapsed_ms()
                answer.append(text)
                yield sse("token", {"text": text})

        # Anything a search returned after the final step event, which happens when the
        # agent stops without the stream seeing a clean tool-finished.
        collected = rag.captured()
        if len(collected) > sent_citations:
            yield sse(
                "citations",
                {"from": sent_citations, "citations": collected[sent_citations:]},
            )

        total_ms = elapsed_ms()
        yield sse(
            "metrics",
            {
                "totalMs": total_ms,
                "ttftMs": ttft_ms,
                "retrievalMs": retrieval_ms,
                # Honest name: this is everything that is not retrieval, which includes
                # queueing and the model's own thinking, not just decoding.
                "otherMs": max(0, total_ms - retrieval_ms),
                "searches": searches,
                "passages": len(rag.captured()),
                "model": config.agent_model(),
                "depth": depth,
                "references": references,
                "traceId": run_id,
            },
        )

        yield sse(
            "done",
            {
                "threadId": thread_id,
                # The authoritative text, so the client persists what the agent produced
                # rather than whatever its own concatenation happened to collect.
                "response": "".join(answer)
                or "The model returned no text. Try rephrasing, or raise the depth.",
                "citations": rag.captured(),
            },
        )

    except Exception as err:
        # The status line went out with the first frame, so this is the only way to say
        # anything went wrong. Logged in full here; the reader gets a sentence.
        logger.exception("Chat stream failed")
        yield sse(
            "error",
            {
                "code": "AGENT_STREAM_FAILED",
                "message": f"The answer stopped early: {type(err).__name__}",
                "fatal": True,
            },
        )
