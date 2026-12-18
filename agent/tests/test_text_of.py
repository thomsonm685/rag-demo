"""Flattening a message's `content` to text.

Regression: with extended thinking on, Anthropic returns `content` as a list of blocks,
not a string. Assigning that straight to a `str` Pydantic field raised a ValidationError
*after* the model had run and been billed — a 500 at the very last step of an otherwise
successful request.
"""

from __future__ import annotations

from main import text_of


def test_plain_string_passes_through() -> None:
    assert text_of("Revenue grew 8%.") == "Revenue grew 8%."


def test_thinking_block_is_dropped_and_text_kept() -> None:
    # The exact shape that caused the 500.
    content = [
        {"type": "thinking", "signature": "EucFCqwDC...", "thinking": "internal reasoning"},
        {"type": "text", "text": "Apple cites supplier concentration [1]."},
    ]
    assert text_of(content) == "Apple cites supplier concentration [1]."


def test_multiple_text_blocks_are_joined() -> None:
    content = [
        {"type": "text", "text": "First. "},
        {"type": "text", "text": "Second."},
    ]
    assert text_of(content) == "First. Second."


def test_tool_use_blocks_are_ignored() -> None:
    content = [
        {"type": "tool_use", "name": "rag_search", "input": {"query": "x"}},
        {"type": "text", "text": "Answer."},
    ]
    assert text_of(content) == "Answer."


def test_no_text_block_reports_rather_than_returning_empty() -> None:
    # A tool-only turn, or thinking that exhausted the token budget. An empty string would
    # render as a blank chat bubble with no explanation.
    result = text_of([{"type": "thinking", "signature": "abc"}])
    assert result
    assert "no text" in result.lower()


def test_bare_strings_in_a_list_are_handled() -> None:
    assert text_of(["a", "b"]) == "ab"


def test_unexpected_shape_does_not_raise() -> None:
    # Better a stringified oddity than a 500 after the model has already been paid for.
    assert text_of(42) == "42"
