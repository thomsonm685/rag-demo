"""The original documents, in plain S3.

Keyed `documents/<document_id>`, where document_id is the slug `metadata.document_slug()`
derives from the filing header — the same id the chunks carry, so one filing has one name
everywhere.

Both the client and the bucket name are resolved lazily. Reading `os.environ` at module
scope made importing this module fail outright when the value was absent, and because
`config` is what loads `.env`, that happened even when the value *was* configured — it
depended on which import ran first.
"""

from __future__ import annotations

import logging
from concurrent.futures import ThreadPoolExecutor, as_completed
from functools import lru_cache
from pathlib import Path
from typing import Any

import config

logger = logging.getLogger(__name__)

KEY_PREFIX = "documents"


@lru_cache(maxsize=1)
def _client() -> Any:
    import boto3

    return boto3.client("s3", region_name=config.aws_region())


def _bucket() -> str:
    bucket = config.document_bucket()
    if not bucket:
        raise RuntimeError(
            "AWS_S3_BUCKET is not set. The document store needs a plain-S3 bucket, "
            "separate from S3_VECTOR_BUCKET."
        )
    return bucket


def is_configured() -> bool:
    """True when a document bucket is named. Lets a caller skip the upload rather than
    fail, which is what keeps the ingest usable without S3."""
    return bool(config.document_bucket())


def key_for(document_id: str) -> str:
    return f"{KEY_PREFIX}/{document_id}"


def upload_document(
    path: Path,
    *,
    document_id: str,
    content_type: str = "text/plain",
) -> dict:
    """Upload an original document from disk."""
    bucket, key = _bucket(), key_for(document_id)
    _client().upload_file(
        Filename=str(path),
        Bucket=bucket,
        Key=key,
        ExtraArgs={"ContentType": content_type},
    )
    logger.info("Stored %s", key)
    return {"document_id": document_id, "bucket": bucket, "key": key}


def put_document(
    body: bytes,
    *,
    document_id: str,
    content_type: str = "text/plain",
) -> dict:
    """The same, for a document that arrived over HTTP and never touched the disk.

    `upload_file` takes a filename; the API path has bytes, so it needs `put_object`.
    """
    bucket, key = _bucket(), key_for(document_id)
    _client().put_object(Bucket=bucket, Key=key, Body=body, ContentType=content_type)
    logger.info("Stored %s", key)
    return {"document_id": document_id, "bucket": bucket, "key": key}


def retrieve_document(document_id: str) -> str:
    """Read one document back. Takes the id, not a bucket and key — the caller should not
    have to know the layout to fetch something this module wrote."""
    response = _client().get_object(Bucket=_bucket(), Key=key_for(document_id))
    return response["Body"].read().decode("utf-8", errors="replace")


def retrieve_many_documents(document_ids: list[str]) -> dict[str, str]:
    """Retrieve multiple documents concurrently."""
    documents = {}

    with ThreadPoolExecutor(max_workers=10) as executor:
        futures = {
            executor.submit(retrieve_document, document_id): document_id
            for document_id in document_ids
        }

        for future in as_completed(futures):
            document_id = futures[future]

            try:
                documents[document_id] = future.result()
            except Exception:
                # Broad on purpose: one unreadable object must not sink the batch. The
                # caller sees the empty string and is expected to say so rather than
                # pretend the document was read.
                logger.exception("Failed to retrieve document %s", document_id)
                documents[document_id] = ""

    return documents

