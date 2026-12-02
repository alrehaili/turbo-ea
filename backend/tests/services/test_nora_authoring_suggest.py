"""``suggest_opportunities`` calls the LLM with the prompt, never the session.

``call_ai`` takes no session (it opens its own short one); passing ``db`` first
made every AI improvement-opportunity suggestion fail with a TypeError. No DB.
"""

from __future__ import annotations

import json

import pytest

from app.services import nora_authoring


@pytest.fixture
def ai(monkeypatch):
    calls: list = []

    async def get_ai_config(db):
        return {"provider": "test"}

    async def landscape_signals(db):
        return ["12 applications have no owner"]

    async def call_ai(*args, **kwargs):
        calls.append((args, kwargs))
        items = [{"title": "Assign owners", "domain": "AA", "priority": "high"}]
        return {"text": json.dumps(items), "truncated": False}

    monkeypatch.setattr(nora_authoring, "get_ai_config", get_ai_config)
    monkeypatch.setattr(nora_authoring, "is_ai_configured", lambda config: True)
    monkeypatch.setattr(nora_authoring, "_landscape_signals", landscape_signals)
    monkeypatch.setattr(nora_authoring, "call_ai", call_ai)
    return calls


async def test_the_prompt_is_the_first_argument_and_the_reply_is_cleaned(ai):
    db = object()
    out = await nora_authoring.suggest_opportunities(db, locale="en")
    ((args, kwargs),) = ai
    assert db not in args
    assert isinstance(args[0], str) and "12 applications have no owner" in args[0]
    assert kwargs["max_tokens"] == 2048
    assert kwargs["system_prompt"]
    assert out == [
        {
            "title": "Assign owners",
            "description": "",
            "domain": "AA",
            "priority": "high",
            "source": "ai",
        }
    ]


async def test_without_ai_configured_nothing_is_called(ai, monkeypatch):
    monkeypatch.setattr(nora_authoring, "is_ai_configured", lambda config: False)
    with pytest.raises(ValueError, match="AI_NOT_CONFIGURED"):
        await nora_authoring.suggest_opportunities(object())
    assert ai == []
