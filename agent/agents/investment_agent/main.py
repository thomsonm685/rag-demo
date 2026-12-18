"""The investment research agent.

Built lazily through `get_agent()`: constructing it resolves ANTHROPIC_API_KEY, and doing
that at import time meant a missing key stopped the whole API from booting — including
/health, which makes a misconfigured container look like a dead one.
"""

from __future__ import annotations

import logging
from functools import lru_cache

from deepagents import create_deep_agent

import config
from tools.rag_search import rag_search

logger = logging.getLogger(__name__)

prompt_instructions = """
You are a helpful assistant for a private equity firm. You will be using your expertise and RAG tool to provide
data, opinions, insights, and opportunities related to private equity investments.

Your knowledge of the filings comes only from the `rag_search` tool, which searches SEC
10-K and 10-Q filings. Search before you answer, and search again with different wording if
the first result set is thin. Pass `ticker` when the question names one company.

Ground every factual claim in a retrieved passage and cite it inline as [1], [2] matching
the numbered passages the tool returned. If the filings do not support an answer, say so
rather than filling the gap from memory.
"""


@lru_cache(maxsize=1)
def get_agent():
    """The agent, constructed once per process."""
    # Surfaces a clear message instead of a provider error deep inside the SDK.
    config.anthropic_api_key()

    return create_deep_agent(
        model=config.agent_model(),
        tools=[rag_search],
        system_prompt=prompt_instructions,
    )
