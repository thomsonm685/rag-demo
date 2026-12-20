"""AGENT_MODEL is the only switch between providers, so it had better behave like one.

The failure this guards against is specific and was real: both agents used to call
`config.anthropic_api_key()` before building, which hard-required ANTHROPIC_API_KEY even
when AGENT_MODEL named OpenAI. An OpenAI deployment could not serve a single request, and
the error named the wrong key.
"""

from __future__ import annotations

import pytest

import config


@pytest.fixture(autouse=True)
def clean_env(monkeypatch: pytest.MonkeyPatch) -> None:
    """No inherited keys: these tests are about what happens when one is missing."""
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)


@pytest.mark.parametrize(
    ("model", "provider"),
    [
        ("anthropic:claude-sonnet-5", "anthropic"),
        ("openai:gpt-5", "openai"),
        # No prefix is legal — init_chat_model infers from the name, so this does too.
        ("claude-sonnet-5", "anthropic"),
        ("gpt-4o-mini", "openai"),
        ("o3-mini", "openai"),
    ],
)
def test_provider_is_read_from_the_model(
    monkeypatch: pytest.MonkeyPatch, model: str, provider: str
) -> None:
    monkeypatch.setenv("AGENT_MODEL", model)
    assert config.model_provider() == provider


def test_an_unrecognised_model_has_no_provider(monkeypatch: pytest.MonkeyPatch) -> None:
    # None rather than a guess: the key check then stands aside and lets
    # init_chat_model raise the specific error it already has for this.
    monkeypatch.setenv("AGENT_MODEL", "something-else-entirely")
    assert config.model_provider() is None


@pytest.mark.parametrize(
    ("model", "key"),
    [("anthropic:claude-sonnet-5", "ANTHROPIC_API_KEY"), ("openai:gpt-5", "OPENAI_API_KEY")],
)
def test_the_right_key_satisfies_the_check(
    monkeypatch: pytest.MonkeyPatch, model: str, key: str
) -> None:
    monkeypatch.setenv("AGENT_MODEL", model)
    monkeypatch.setenv(key, "sk-test")
    config.require_model_key()  # does not raise


def test_the_other_providers_key_does_not_satisfy_it(monkeypatch: pytest.MonkeyPatch) -> None:
    # The regression in one line: an Anthropic key must not let an OpenAI model through.
    monkeypatch.setenv("AGENT_MODEL", "openai:gpt-5")
    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-ant-test")
    with pytest.raises(RuntimeError, match="OPENAI_API_KEY"):
        config.require_model_key()


def test_a_missing_key_names_itself_and_the_model(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("AGENT_MODEL", "anthropic:claude-sonnet-5")
    with pytest.raises(RuntimeError) as err:
        config.require_model_key()
    message = str(err.value)
    assert "ANTHROPIC_API_KEY" in message
    assert "anthropic:claude-sonnet-5" in message


def test_an_unknown_provider_is_left_alone(monkeypatch: pytest.MonkeyPatch) -> None:
    # Not every provider LangChain supports is listed here, and refusing to start would
    # make this check the obstacle rather than the help.
    monkeypatch.setenv("AGENT_MODEL", "groq:llama-3.3-70b")
    config.require_model_key()  # does not raise
