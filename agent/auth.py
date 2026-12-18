"""Shared-secret auth between the backend and this agent.

The agent is internal: only the Node backend calls it, never a browser. So instead of
user sessions it checks a signature derived from a secret both processes hold.

    X-Agent-Timestamp: 1765824000
    X-Agent-Token:     hmac_sha256(secret, "<timestamp>:<method>:<path>")

A bare `sha256(secret)` would have been simpler still, but it is the same bytes on every
request — anyone who sees one header can replay it forever. Binding the signature to a
timestamp and the route costs two extra lines and makes a captured header useless after
`SIGNATURE_WINDOW_SECONDS`, and useless on any other route.
"""

from __future__ import annotations

import hashlib
import hmac
import logging
import time

from fastapi import Header, HTTPException, Request

import config

logger = logging.getLogger(__name__)

# How far a request's timestamp may be from ours. Generous enough for ordinary clock
# drift between containers, short enough that a captured header dies quickly.
SIGNATURE_WINDOW_SECONDS = 300


def sign(secret: str, timestamp: str, method: str, path: str) -> str:
    message = f"{timestamp}:{method.upper()}:{path}".encode()
    return hmac.new(secret.encode(), message, hashlib.sha256).hexdigest()


async def require_agent_token(
    request: Request,
    x_agent_token: str | None = Header(None),
    x_agent_timestamp: str | None = Header(None),
) -> None:
    """FastAPI dependency. Rejects anything the backend did not sign."""
    secret = config.agent_shared_secret()

    if not secret:
        # Fail closed. An agent with no secret would otherwise accept calls from anyone
        # who can reach the port, and it holds an Anthropic key that costs money.
        raise HTTPException(
            status_code=503,
            detail="AGENT_SHARED_SECRET is not configured on the agent.",
        )

    if not x_agent_token or not x_agent_timestamp:
        raise HTTPException(status_code=401, detail="Missing X-Agent-Token/X-Agent-Timestamp")

    try:
        age = abs(time.time() - int(x_agent_timestamp))
    except ValueError as err:
        raise HTTPException(status_code=401, detail="Malformed X-Agent-Timestamp") from err

    if age > SIGNATURE_WINDOW_SECONDS:
        raise HTTPException(status_code=401, detail="Signature expired")

    expected = sign(secret, x_agent_timestamp, request.method, request.url.path)

    # compare_digest, not ==, so a wrong token cannot be guessed a byte at a time from
    # how long the comparison took.
    if not hmac.compare_digest(expected, x_agent_token):
        logger.warning("Rejected unsigned call to %s", request.url.path)
        raise HTTPException(status_code=401, detail="Invalid X-Agent-Token")
