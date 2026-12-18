"""The vector store the agent retrieves from and the ingest writes to.

Built lazily: importing this module must not download a 400MB embedding model or open an
AWS connection. Call `get_vector_store()` at the point of use.

Which store you get depends on one variable:

    S3_VECTOR_BUCKET set    -> AmazonS3Vectors (durable, what production uses)
    unset                   -> InMemoryVectorStore (evaporates on restart)

The previous version assigned `vector_store` twice, so the AmazonS3Vectors instance was
constructed and then immediately discarded — S3 was dead code and everything went to RAM.
Making the choice explicit is what keeps that from happening silently again.
"""

from __future__ import annotations

import logging
from functools import lru_cache

from langchain_core.embeddings import Embeddings
from langchain_core.vectorstores import VectorStore

import config

logger = logging.getLogger(__name__)


@lru_cache(maxsize=1)
def get_embeddings() -> Embeddings:
    """The embedding model, loaded once per process.

    First call downloads the model into HF_HOME (~400MB for fin-mpnet-base) and is slow;
    every call after that is free.
    """
    from langchain_huggingface import HuggingFaceEmbeddings

    model = config.embedding_model()
    logger.info("Loading embedding model %s", model)
    return HuggingFaceEmbeddings(model_name=model)


@lru_cache(maxsize=1)
def get_vector_store() -> VectorStore:
    bucket = config.s3_vector_bucket()

    if not bucket:
        from langchain_core.vectorstores import InMemoryVectorStore

        logger.warning(
            "S3_VECTOR_BUCKET is not set — using an in-memory vector store. "
            "Everything ingested is lost when this process exits."
        )
        return InMemoryVectorStore(embedding=get_embeddings())

    from langchain_aws.vectorstores import AmazonS3Vectors

    index = config.s3_vector_index()
    logger.info("Using S3 vector bucket %s (index %s)", bucket, index)
    return AmazonS3Vectors(
        vector_bucket_name=bucket,
        index_name=index,
        embedding=get_embeddings(),
        region_name=config.aws_region(),
    )


def reset() -> None:
    """Test seam — drops the memoised store and embeddings."""
    get_vector_store.cache_clear()
    get_embeddings.cache_clear()
