"""Parse the header block that every filing in data/sec_data carries.

Each file starts with a colon-delimited block followed by a rule, then the filing body:

    Company: Apple Inc
    Ticker: AAPL
    Filing Type: 10-K (Annual Report)
    Filing Date: 2022-10-28
    Report Period: 2022-09-24
    Quarter: 2022Q3
    CIK: 0000320193
    Source: SEC EDGAR
    URL: https://www.sec.gov/Archives/edgar/data/320193/...
    ============================================================

That block is the citation payload — ticker, form type, filing date and the canonical SEC
URL. It is also the only thing that identifies which company a chunk belongs to, so it is
both lifted into metadata (filterable) and stamped onto every chunk's text (visible to the
embedding model and to the LLM reading retrieved context).
"""

from __future__ import annotations

import hashlib
import re
from pathlib import Path
from typing import Any

# The run of '=' that closes the header block.
_RULE = re.compile(r"^={10,}\s*$")
_HEADER_LINE = re.compile(r"^([A-Za-z][A-Za-z ]{1,30}):\s*(.*)$")

# Header label → metadata key.
_FIELDS = {
    "company": "company",
    "ticker": "ticker",
    "filing type": "filing_type",
    "filing date": "filing_date",
    "report period": "report_period",
    "quarter": "quarter",
    "cik": "cik",
    "source": "source_name",
    "url": "url",
}

# AAPL_10K_2022Q3_2022-10-28_full.txt  /  ABBV_10K_2025-02-14_full.txt
_FILENAME = re.compile(
    r"^(?P<ticker>[A-Z.]+)_(?P<form>10[KQ])"
    r"(?:_(?P<quarter>\d{4}Q\d))?"
    r"_(?P<filing_date>\d{4}-\d{2}-\d{2})",
)

# How many lines to scan before giving up on finding a header.
_MAX_HEADER_LINES = 40


def _normalise_form(filing_type: str) -> str:
    """'10-K (Annual Report)' -> '10-K'. Leaves anything unrecognised alone."""
    match = re.match(r"\s*(10-[KQ]|8-K|20-F|S-1)", filing_type, re.IGNORECASE)
    return match.group(1).upper() if match else filing_type.strip()


def parse_filing(text: str, *, filename: str | None = None) -> tuple[str, dict[str, Any]]:
    """Split a filing into (body, metadata).

    The header is stripped from the body so it is not chunked as content — it is
    reattached to every chunk by `context_prefix()` instead.

    Falls back to the filename when a file has no header block, and returns the text
    unchanged with whatever metadata could be inferred. Never raises: an unparseable
    document still ingests, just with thinner metadata.
    """
    meta: dict[str, Any] = {}
    lines = text.splitlines()
    body_start = 0

    for index, line in enumerate(lines[:_MAX_HEADER_LINES]):
        if _RULE.match(line):
            body_start = index + 1
            break
        match = _HEADER_LINE.match(line)
        if match:
            label = match.group(1).strip().lower()
            key = _FIELDS.get(label)
            if key:
                value = match.group(2).strip()
                if value:
                    meta[key] = value
    else:
        # No rule found in the scanned window — treat the whole thing as body.
        body_start = 0

    if filename:
        meta.setdefault("filename", filename)
        match = _FILENAME.match(Path(filename).name)
        if match:
            # The filename is the fallback, never an override: the header is authoritative.
            for key, value in match.groupdict().items():
                if value:
                    meta.setdefault("form" if key == "form" else key, value)

    if "filing_type" in meta:
        meta["form"] = _normalise_form(meta["filing_type"])
    elif "form" in meta:
        # From the filename: '10K' -> '10-K'
        meta["form"] = re.sub(r"^10([KQ])$", r"10-\1", str(meta["form"]).upper())

    if "filing_date" in meta:
        meta.setdefault("filing_year", str(meta["filing_date"])[:4])

    body = "\n".join(lines[body_start:]).lstrip("\n")
    return (body or text), meta


def context_prefix(meta: dict[str, Any]) -> str:
    """A one-line identity stamp prepended to every chunk.

    Without this only the first chunk of a 10-K knows which company it belongs to — the
    other ~300 are anonymous prose, which is how a retriever ends up citing Tesla's
    revenue in an answer about Apple.
    """
    parts = [
        str(meta.get("ticker") or "").strip(),
        str(meta.get("company") or "").strip(),
        str(meta.get("form") or "").strip(),
    ]
    date = str(meta.get("filing_date") or "").strip()
    if date:
        parts.append(f"filed {date}")
    quarter = str(meta.get("quarter") or "").strip()
    if quarter:
        parts.append(quarter)

    kept = [part for part in parts if part]
    return f"[{' · '.join(kept)}]" if kept else ""


def document_slug(meta: dict[str, Any], *, fallback: str = "doc") -> str:
    """Stable, human-readable identity for one source document.

    Chunk ids are built from this, so it must not change between runs — otherwise a
    re-ingest writes chunk 0 of a new document over chunk 0 of an old one.
    """
    for candidate in (
        "_".join(str(meta[key]) for key in ("ticker", "form", "filing_date") if meta.get(key)),
        str(meta.get("filename") or ""),
        fallback,
    ):
        if candidate:
            slug = re.sub(r"[^A-Za-z0-9._-]+", "-", candidate).strip("-")
            if slug:
                return slug
    return fallback


def chunk_id(slug: str, index: int, content: str) -> str:
    """`AAPL_10-K_2022-10-28:0007:9f2a1c` — ordered, unique, and content-aware.

    The content hash means an edited document re-ingests as new vectors instead of
    silently shadowing the old text under a reused id.
    """
    digest = hashlib.sha1(content.encode("utf-8")).hexdigest()[:6]
    return f"{slug}:{index:04d}:{digest}"
