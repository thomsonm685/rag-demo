"""The investment research agent.

Built lazily through `get_agent()`: constructing it resolves ANTHROPIC_API_KEY, and doing
that at import time meant a missing key stopped the whole API from booting — including
/health, which makes a misconfigured container look like a dead one.

One graph is built per depth rather than one per request. The system prompt and the token
ceiling both change with depth, and neither can be swapped on a compiled graph — so the
cache is keyed on depth and holds at most three.
"""

from __future__ import annotations

import logging
from functools import lru_cache
from typing import Literal

from deepagents import create_deep_agent
from langchain.chat_models import init_chat_model

import config
from tools.rag_search import SearchContext, rag_search

logger = logging.getLogger(__name__)

Depth = Literal["brief", "standard", "deep"]
DEFAULT_DEPTH: Depth = "standard"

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

# What each depth asks for, in words the model acts on, plus a hard ceiling so "deep"
# cannot run away. The search budget is a genuine instruction, not decoration: depth is
# meant to change how hard the agent looks, not only how much it writes.
_DEPTH_PROMPTS: dict[Depth, str] = {
    "brief": """
Answer briefly — around 200 words. One search is usually enough; run a second only if the
first returns nothing usable. Lead with the answer, skip the preamble, and cite as you go.
""",
    "standard": """
Answer at moderate length — around 500 words. Run a second search when the first result set
is thin or the question covers more than one company or period.
""",
    "deep": """
Answer thoroughly — 1000 words or more where the material supports it. Search at least four
times, varying the wording and the angle, and re-query whenever a result set is thin or
raises something the first pass missed. Cover what the filings disagree on, what changed
between periods, and what is conspicuously absent. Do not pad: length should come from
additional sourced material, never from restating what you have already said.
""",
}

_DEPTH_MAX_TOKENS: dict[Depth, int] = {
    "brief": 1024,
    "standard": 2048,
    "deep": 8192,
}


@lru_cache(maxsize=len(_DEPTH_PROMPTS))
def get_agent(depth: Depth = DEFAULT_DEPTH):
    """The agent for one depth, constructed once per process per depth."""
    # Surfaces a clear message naming the key this provider needs, instead of an
    # error from inside whichever SDK AGENT_MODEL selected.
    config.require_model_key()

    if depth not in _DEPTH_PROMPTS:
        depth = DEFAULT_DEPTH

    # A model instance rather than the plain model string, because the token ceiling is
    # half of what makes depth mean anything.
    model = init_chat_model(config.agent_model(), max_tokens=_DEPTH_MAX_TOKENS[depth])

    return create_deep_agent(
        model=model,
        tools=[rag_search],
        system_prompt=prompt_instructions + _DEPTH_PROMPTS[depth],
        # Lets the caller's passage count reach rag_search without the model choosing it.
        context_schema=SearchContext,
    )
