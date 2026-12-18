"""Bulk ingest of the bundled filing corpus — run by hand, not by the API.

    python -m embeddings.manual_upload                 # data/test  (1 file, smoke test)
    python -m embeddings.manual_upload --dir data/sec_data
    python -m embeddings.manual_upload --dir data/sec_data --limit 5
    python -m embeddings.manual_upload --dir data/sec_data --restart

Always run it as a module from `agent/`, never as a path. The old version could not be run
at all: `from .vector_store import ...` requires package context (so, from `agent/`), while
`path="../data/test"` resolved against the CWD and only pointed at the corpus from inside
`embeddings/`. Paths here are resolved against the agent directory, so the CWD no longer
matters.

Scale is the reason this is a script and not a request. The corpus is ~82MB over 246
filings, roughly 100,000 chunks; on CPU that is hours of embedding. So:

  * chunks are written in batches, not one call at the end;
  * progress is checkpointed per file, so Ctrl-C and re-run resumes instead of restarting;
  * a file that fails is recorded and skipped rather than killing the run.
"""

from __future__ import annotations

import argparse
import json
import logging
import sys
import time
from pathlib import Path

import config

from . import document_store
from .upload import UnsupportedDocument, build_chunks, write_chunks

logger = logging.getLogger(__name__)

CHECKPOINT_NAME = ".ingest-checkpoint.json"


def _resolve(target: str) -> Path:
    """Resolve against the agent directory, so this works from any CWD."""
    path = Path(target)
    return path if path.is_absolute() else (config.AGENT_DIR / path)


class Checkpoint:
    """Which files are already in the store, kept next to the data being ingested."""

    def __init__(self, path: Path) -> None:
        self.path = path
        self.done: dict[str, int] = {}
        self.failed: dict[str, str] = {}
        if path.exists():
            try:
                saved = json.loads(path.read_text())
                self.done = dict(saved.get("done", {}))
                self.failed = dict(saved.get("failed", {}))
            except (json.JSONDecodeError, OSError) as err:
                logger.warning("Ignoring unreadable checkpoint %s (%s)", path, err)

    def save(self) -> None:
        payload = {"done": self.done, "failed": self.failed}
        # Write-then-rename so a Ctrl-C mid-write cannot leave a truncated file.
        tmp = self.path.with_suffix(".tmp")
        tmp.write_text(json.dumps(payload, indent=2))
        tmp.replace(self.path)

    def clear(self) -> None:
        self.done.clear()
        self.failed.clear()
        self.path.unlink(missing_ok=True)


def ingest_directory(
    directory: Path,
    *,
    pattern: str = "**/*.txt",
    limit: int | None = None,
    restart: bool = False,
    batch_size: int | None = None,
) -> int:
    """Ingest every matching file. Returns the number of chunks written this run."""
    if not directory.is_dir():
        raise SystemExit(f"No such directory: {directory}")

    files = sorted(p for p in directory.glob(pattern) if p.is_file())
    if not files:
        raise SystemExit(f"No files matching {pattern!r} under {directory}")

    checkpoint = Checkpoint(directory / CHECKPOINT_NAME)
    if restart:
        checkpoint.clear()
        print("Checkpoint cleared — starting from the beginning.")

    pending = [p for p in files if p.name not in checkpoint.done]
    if limit is not None:
        pending = pending[:limit]

    print(
        f"{len(files)} file(s) found, {len(checkpoint.done)} already ingested, {len(pending)} to do."
    )
    if not pending:
        print("Nothing to do.")
        return 0

    total_chunks = 0
    started = time.monotonic()

    for index, path in enumerate(pending, start=1):
        label = f"[{index}/{len(pending)}] {path.name}"
        try:
            text = path.read_text(encoding="utf-8", errors="replace")

            chunks, meta, slug = build_chunks(text, filename=str(path))
            if not chunks:
                raise UnsupportedDocument("produced no chunks")

            # The slug build_chunks already derived is the document's id everywhere: in
            # the chunk metadata, in the chunk ids, and as the S3 key. Setting it from the
            # filename here gave one filing two names — the upload route still used the
            # slug — and left each chunk's id prefix disagreeing with its own document_id,
            # since the ids were built before the overwrite.
            if document_store.is_configured():
                document_store.upload_document(path, document_id=slug)

            print(
                f"{label} -> {len(chunks)} chunks ({meta.get('ticker', '?')} "
                f"{meta.get('form', '?')} {meta.get('filing_date', '?')})",
                flush=True,
            )

            written = write_chunks(chunks, batch_size=batch_size)
            total_chunks += len(written)

            checkpoint.done[path.name] = len(written)
            checkpoint.failed.pop(path.name, None)

        except KeyboardInterrupt:
            checkpoint.save()
            elapsed = time.monotonic() - started
            print(
                f"\nInterrupted after {total_chunks} chunks in {elapsed:.0f}s. "
                f"Re-run to resume from {path.name}."
            )
            raise

        except Exception as err:
            logger.exception("Failed on %s", path.name)
            checkpoint.failed[path.name] = f"{type(err).__name__}: {err}"
            print(f"{label} -> FAILED ({type(err).__name__}: {err})", flush=True)

        # Checkpoint after every file: the unit of lost work is one filing, not the run.
        checkpoint.save()

    elapsed = time.monotonic() - started
    print(f"\nDone. {total_chunks} chunks from {len(pending)} file(s) in {elapsed:.0f}s.")
    if checkpoint.failed:
        print(f"{len(checkpoint.failed)} file(s) failed:")
        for name, reason in checkpoint.failed.items():
            print(f"  {name}: {reason}")
    return total_chunks


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description=__doc__ or "", formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument(
        "--dir",
        default="data/test",
        help="Directory to ingest, relative to agent/ (default: data/test)",
    )
    parser.add_argument("--pattern", default="**/*.txt", help="Glob within --dir")
    parser.add_argument(
        "--limit", type=int, default=None, help="Only ingest the first N pending files"
    )
    parser.add_argument(
        "--batch-size",
        type=int,
        default=None,
        help=f"Chunks per write (default: EMBED_BATCH_SIZE, currently {config.embed_batch_size()})",
    )
    parser.add_argument(
        "--restart", action="store_true", help="Discard the checkpoint and re-ingest everything"
    )
    parser.add_argument("--dry-run", action="store_true", help="Parse and chunk, but write nothing")
    args = parser.parse_args(argv)

    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    directory = _resolve(args.dir)

    if args.dry_run:
        files = sorted(p for p in directory.glob(args.pattern) if p.is_file())
        if args.limit is not None:
            files = files[: args.limit]
        grand_total = 0
        for path in files:
            text = path.read_text(encoding="utf-8", errors="replace")
            chunks, meta, _ = build_chunks(text, filename=str(path))
            grand_total += len(chunks)
            print(
                f"{path.name}: {len(chunks)} chunks  "
                f"{meta.get('ticker')} {meta.get('form')} {meta.get('filing_date')}"
            )
        print(f"\n{len(files)} file(s), {grand_total} chunks. Nothing written (--dry-run).")
        return 0

    ingest_directory(
        directory,
        pattern=args.pattern,
        limit=args.limit,
        restart=args.restart,
        batch_size=args.batch_size,
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
