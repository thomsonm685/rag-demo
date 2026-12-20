"""Whole filings, by id, for the report agent.

`rag_search` returns passages; this returns documents. A report that synthesises across
several filings needs more than the 900-character snippets retrieval hands back, and the
ids it needs are exactly the `document_id`s those citations already carry.

Three things this does that the obvious version does not, each because the report agent's
own instructions require it:

  * names what it could not fetch. The prompt says "do not imply that you reviewed" a
    document that was unavailable — a model cannot honour that if a failed fetch is
    indistinguishable from a document that happened to be short.
  * labels each block with its id, so a claim can be attributed to a filing rather than
    to the concatenation.
  * truncates. A 10-K is a few hundred thousand characters and three of them do not fit
    in a context window; silently overflowing is worse than visibly cutting.
"""

from __future__ import annotations

import logging

from langchain_core.tools import tool

from embeddings.document_store import retrieve_many_documents

logger = logging.getLogger(__name__)

# Per document. Enough to carry the substance of a filing's narrative sections; small
# enough that a handful of them still leave room to write the report.
MAX_DOCUMENT_CHARS = 60_000

# Refuse rather than truncate an absurd request: ten documents at the cap is already
# more than the model can hold, and the agent should ask for what it needs.
MAX_DOCUMENTS = 8


@tool
def fetch_documents_by_ids(ids: list[str]) -> str:
    """Fetch whole filings by their document ids, for quoting and synthesis.

    Use the `document_id` from a citation (e.g. `NVDA_10-K_2025-02-26`). Ask only for
    documents you will actually use — each one is large.

    Args:
        ids: Document ids to fetch. At most 8 at a time.

    Returns:
        One labelled block per document, and a note naming any that could not be read.
    """
    if not ids:
        return "No document ids were given."

    if len(ids) > MAX_DOCUMENTS:
        return (
            f"Too many documents at once ({len(ids)}). Ask for at most {MAX_DOCUMENTS}, "
            "starting with the ones most likely to carry the answer."
        )

    documents = retrieve_many_documents(ids)

    blocks: list[str] = []
    missing: list[str] = []

    for document_id in ids:
        text = documents.get(document_id) or ""
        if not text:
            missing.append(document_id)
            continue

        truncated = len(text) > MAX_DOCUMENT_CHARS
        body = text[:MAX_DOCUMENT_CHARS]
        # The marker is inside the block so the model sees it where the text stops, not
        # in a footnote it may not connect to this document.
        tail = (
            f"\n\n[Truncated at {MAX_DOCUMENT_CHARS:,} characters. "
            "Use rag_search for passages beyond this point.]"
            if truncated
            else ""
        )
        blocks.append(f"=== DOCUMENT {document_id} ===\n{body}{tail}")

    if missing:
        logger.warning("Could not fetch %d of %d documents: %s", len(missing), len(ids), missing)
        blocks.append(
            "=== COULD NOT BE READ ===\n"
            + "\n".join(missing)
            + "\n\nThese were not retrieved. Do not describe their contents or imply that "
            "you reviewed them."
        )

    return "\n\n".join(blocks) if blocks else "None of the requested documents could be read."
