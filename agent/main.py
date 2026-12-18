"""FastAPI surface for the agent.

    GET  /health   liveness (unauthenticated — container probes need it)
    POST /chat     ask the agent a question; returns the answer and its citations
    POST /search   raw retrieval, no model call
    POST /upload   ingest one document into the vector store

Run it as a module from `agent/`:

    uvicorn main:app --reload --port 8000

Imports here are absolute, not relative. `main` is the top-level module uvicorn loads, so
`from .agents...` raises "attempted relative import with no known parent package" — the
leading dot only works inside a package.

Everything except /health requires a signature from the Node backend. See auth.py.
"""

from __future__ import annotations

import logging

import uvicorn
from fastapi import Depends, FastAPI, File, Form, HTTPException, UploadFile
from pydantic import BaseModel, Field

import config
from auth import require_agent_token
from embeddings.upload import UnsupportedDocument, ingest_text

logger = logging.getLogger(__name__)

app = FastAPI(title="SEC filings agent", version="0.1.0")

# Rejected before anything is read into memory. A 10-K is ~250KB of text; 25MB is generous
# for a filing and still bounded.
MAX_UPLOAD_BYTES = 25 * 1024 * 1024

# Applied per route rather than app-wide so /health stays open to container probes.
signed = [Depends(require_agent_token)]


class Message(BaseModel):
    role: str = Field(..., pattern="^(user|assistant)$")
    content: str = Field(..., min_length=1)


class ChatRequest(BaseModel):
    """The agent is stateless, so the client sends the whole conversation each time."""

    message: str | None = Field(
        None, min_length=1, description="A single question. Use this or `messages`, not both."
    )
    messages: list[Message] | None = Field(
        None, description="Full conversation history, oldest first."
    )
    thread_id: str | None = Field(None, description="Opaque client-supplied conversation id.")

    def to_messages(self) -> list[dict[str, str]]:
        if self.messages:
            return [m.model_dump() for m in self.messages]
        if self.message:
            return [{"role": "user", "content": self.message}]
        raise ValueError("Provide either `message` or `messages`.")


class Citation(BaseModel):
    document_id: str | None = None
    company: str | None = None
    ticker: str | None = None
    form: str | None = None
    filing_date: str | None = None
    quarter: str | None = None
    cik: str | None = None
    url: str | None = None
    chunk_index: int | None = None
    score: float | None = None
    snippet: str | None = None


class ChatResponse(BaseModel):
    response: str
    citations: list[Citation] = Field(default_factory=list)
    thread_id: str | None = None


class SearchRequest(BaseModel):
    query: str = Field(..., min_length=1)
    limit: int = Field(10, ge=1, le=50)
    ticker: str | None = None


def text_of(content: object) -> str:
    """Flatten a message's `content` to plain text.

    With extended thinking on, Anthropic returns `content` as a list of blocks rather than
    a string — typically a `thinking` block carrying a signature, then the `text` block
    with the actual answer. Reading `.content` straight into a `str` field raised
    `ValidationError: Input should be a valid string` *after* the model had already run and
    been paid for, which is the worst possible place to fail.

    Only `text` blocks are joined. Thinking blocks are the model's scratchpad: they are not
    the answer, and forwarding them to a browser would leak reasoning the user did not ask
    to see.
    """
    if isinstance(content, str):
        return content

    if isinstance(content, list):
        parts: list[str] = []
        for block in content:
            if isinstance(block, str):
                parts.append(block)
            elif isinstance(block, dict) and block.get("type") == "text":
                parts.append(str(block.get("text", "")))
            # Any other block type (thinking, tool_use, redacted_thinking) is skipped.
        joined = "".join(parts).strip()
        if joined:
            return joined
        # A reply with no text block at all is a real outcome — a tool-only turn, or a
        # thinking block that hit the token ceiling before producing prose. Say so rather
        # than returning "" and letting the UI render an empty bubble.
        return "The model returned no text. Try rephrasing, or raise the token limit."

    return str(content)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "healthy"}


@app.post("/chat", response_model=ChatResponse, dependencies=signed)
def chat(request: ChatRequest) -> ChatResponse:
    try:
        messages = request.to_messages()
    except ValueError as err:
        raise HTTPException(status_code=422, detail=str(err)) from err

    # Imported here, not at module scope: constructing the agent needs ANTHROPIC_API_KEY,
    # and a missing key should fail this request rather than stop the server from booting
    # (which would also take /health down and make the container look dead).
    from agents.investment_agent.main import get_agent
    from tools import rag_search as rag

    # The tool records what it retrieved; reading it back is how the answer and its
    # references arrive together, which is the whole point of the product.
    rag.start_capture()
    result = get_agent().invoke({"messages": messages})

    return ChatResponse(
        response=text_of(result["messages"][-1].content),
        citations=[Citation(**c) for c in rag.captured()],
        thread_id=request.thread_id,
    )


@app.post("/search", dependencies=signed)
def search(request: SearchRequest) -> dict[str, object]:
    """Retrieval only — no model call, no tokens spent. Useful for debugging relevance."""
    from tools import rag_search as rag

    rag.start_capture()
    rag.rag_search.invoke(
        {"query": request.query, "limit": request.limit, "ticker": request.ticker}
    )
    return {"query": request.query, "citations": rag.captured()}


@app.post("/upload", dependencies=signed)
async def upload(
    file: UploadFile = File(..., description="A filing as .txt"),
    ticker: str | None = Form(None, description="Override the parsed ticker"),
    company: str | None = Form(None, description="Override the parsed company name"),
) -> dict[str, object]:
    """Parse, chunk and index one document.

    The filing's own header block supplies company, ticker, form, date, CIK and the SEC
    URL; the form fields are only an override for a document that has no header.
    """
    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=400, detail="Uploaded file is empty")
    if len(raw) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"File is larger than {MAX_UPLOAD_BYTES // (1024 * 1024)}MB",
        )

    try:
        result = ingest_text(
            raw,
            filename=file.filename,
            extra_metadata={"ticker": ticker, "company": company},
        )
    except UnsupportedDocument as err:
        raise HTTPException(status_code=422, detail=str(err)) from err
    except Exception as err:
        logger.exception("Ingest failed for %s", file.filename)
        raise HTTPException(status_code=502, detail=f"Ingest failed: {err}") from err

    return {"status": "indexed", **result.summary()}


def run() -> None:
    """Console-script entry point."""
    logging.basicConfig(level=logging.INFO)
    uvicorn.run(app, host="0.0.0.0", port=config.port())


def manual_upload() -> None:
    """Entry point for the bulk corpus ingest.

    Deliberately NOT called at module scope. `main` is imported once per uvicorn worker
    and again on every --reload restart, so a call here re-ingests the whole corpus before
    the server will serve a request — and argparse would read uvicorn's own flags
    (--reload, --port) as its own and exit. Run the ingest as its own command instead:

        uv run python -m embeddings.manual_upload --dir data/sec_data

    The API's own ingest path is POST /upload, which takes one document at a time.
    """
    from embeddings.manual_upload import main as manual_upload_main

    manual_upload_main()


if __name__ == "__main__":
    run()
