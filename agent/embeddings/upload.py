"""Ingest a single document into the vector store — the path the API uses.

This module is a library: importing it does nothing. The bulk ingest of the bundled
corpus lives in `manual_upload.py`, which calls straight into `ingest_text()` here so the
two paths cannot drift apart.

The sequence for one document:

    bytes/str  ->  parse header  ->  split body  ->  stamp each chunk  ->  write

Every chunk gets the filing's identity in two places: in `metadata` so it can be filtered
(ticker, form, filing_year), and prepended to `page_content` so the embedding and the
reading model both see which company and period the text belongs to.
"""

from __future__ import annotations

import logging
from collections.abc import Iterable, Sequence
from dataclasses import dataclass, field
from typing import Any

from langchain_core.documents import Document
from langchain_text_splitters import RecursiveCharacterTextSplitter

import config

from . import document_store
from .metadata import chunk_id, context_prefix, document_slug, parse_filing
from .vector_store import get_vector_store

logger = logging.getLogger(__name__)

# Splitting on paragraph -> line -> word -> character keeps sentences intact where it can
# and only falls back to hard cuts inside unbroken runs (tables, XBRL blobs).
_SEPARATORS = ["\n\n", "\n", " ", ""]


class UnsupportedDocument(ValueError):
    """Raised for input this module will not attempt to parse."""


@dataclass
class IngestResult:
    """What one ingest did, in terms the API can return verbatim."""

    document_id: str
    chunks: int
    metadata: dict[str, Any] = field(default_factory=dict)
    chunk_ids: list[str] = field(default_factory=list)

    def summary(self) -> dict[str, Any]:
        citation = {
            key: self.metadata.get(key)
            for key in ("company", "ticker", "form", "filing_date", "quarter", "cik", "url")
            if self.metadata.get(key)
        }
        return {"document_id": self.document_id, "chunks": self.chunks, "citation": citation}


def _splitter() -> RecursiveCharacterTextSplitter:
    return RecursiveCharacterTextSplitter(
        chunk_size=config.chunk_size(),
        chunk_overlap=config.chunk_overlap(),
        separators=_SEPARATORS,
    )


def decode(raw: bytes | str, *, filename: str | None = None) -> str:
    """Bytes to text, tolerantly.

    Filings from EDGAR are not reliably UTF-8. Replacing an undecodable byte is better
    than refusing a 200-page document over one mangled character.
    """
    if isinstance(raw, str):
        return raw
    for encoding in ("utf-8", "cp1252", "latin-1"):
        try:
            return raw.decode(encoding)
        except UnicodeDecodeError:
            continue
    logger.warning("Falling back to lossy decode for %s", filename or "<unnamed>")
    return raw.decode("utf-8", errors="replace")


def build_chunks(
    text: str,
    *,
    filename: str | None = None,
    extra_metadata: dict[str, Any] | None = None,
) -> tuple[list[Document], dict[str, Any], str]:
    """Parse and split one document. Returns (chunks, filing metadata, document slug).

    Pure — no store access, so it is cheap to unit test.
    """
    body, meta = parse_filing(text, filename=filename)
    if extra_metadata:
        meta.update({k: v for k, v in extra_metadata.items() if v is not None})

    slug = document_slug(meta, fallback=filename or "document")
    prefix = context_prefix(meta)

    pieces = _splitter().split_text(body)
    total = len(pieces)

    chunks: list[Document] = []
    for index, piece in enumerate(pieces):
        # The identity stamp goes into the text itself, not just metadata: a retrieved
        # chunk is read by the model as plain prose, and without this only chunk 0 of a
        # 300-chunk 10-K says which company it describes.
        content = f"{prefix}\n\n{piece}" if prefix else piece
        chunks.append(
            Document(
                id=chunk_id(slug, index, piece),
                page_content=content,
                metadata={
                    **meta,
                    "document_id": slug,
                    "chunk_index": index,
                    "chunk_total": total,
                },
            )
        )
    return chunks, meta, slug


def write_chunks(chunks: Sequence[Document], *, batch_size: int | None = None) -> list[str]:
    """Write chunks to the store in batches, returning the ids written.

    Batched because `add_documents` on tens of thousands of chunks is one request that
    either succeeds after an hour or fails and loses everything.
    """
    if not chunks:
        return []

    store = get_vector_store()
    size = batch_size or config.embed_batch_size()
    written: list[str] = []

    for start in range(0, len(chunks), size):
        batch = list(chunks[start : start + size])
        ids = [doc.id for doc in batch if doc.id]
        store.add_documents(batch, ids=ids)
        written.extend(ids)
        logger.debug("Wrote %d/%d chunks", len(written), len(chunks))

    return written


def ingest_text(
    raw: bytes | str,
    *,
    filename: str | None = None,
    extra_metadata: dict[str, Any] | None = None,
    batch_size: int | None = None,
) -> IngestResult:
    """Parse, chunk and store one document. The single entry point for both callers."""
    text = decode(raw, filename=filename)
    if not text.strip():
        raise UnsupportedDocument("Document is empty")

    chunks, meta, slug = build_chunks(text, filename=filename, extra_metadata=extra_metadata)
    if not chunks:
        raise UnsupportedDocument("Document produced no chunks")

    # Keep the original alongside its vectors. `put_document`, not `upload_document`:
    # this path has bytes that never touched the disk. Best effort — the searchable copy
    # already exists by the time this runs, so a storage failure must not undo it.
    if document_store.is_configured():
        try:
            document_store.put_document(
                text.encode("utf-8"), document_id=slug, content_type="text/plain"
            )
        except Exception:
            logger.exception("Storing the original for %s failed", slug)

    ids = write_chunks(chunks, batch_size=batch_size)
    logger.info("Ingested %s as %d chunks", slug, len(ids))
    return IngestResult(document_id=slug, chunks=len(ids), metadata=meta, chunk_ids=ids)


def delete_document(document_id: str, chunk_ids: Iterable[str]) -> None:
    """Remove a document's chunks. Ids must be kept by the caller — the store indexes by
    id, not by document."""
    ids = list(chunk_ids)
    if ids:
        get_vector_store().delete(ids=ids)
        logger.info("Deleted %d chunks for %s", len(ids), document_id)
