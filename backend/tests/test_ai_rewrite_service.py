
import json
from types import SimpleNamespace

import pytest

from app.core.config import settings
from app.services import ai_rewrite_service
from app.services.ai_errors import AIProviderResponseError


def _build_fake_client(output_text):
    state = {"calls": []}

    class FakeResponses:
        def create(self, **kwargs):
            state["calls"].append(kwargs)
            return SimpleNamespace(output_text=output_text)

    class FakeClient:
        responses = FakeResponses()

    return FakeClient(), state


def _valid_response(
    rewritten_text="Hello, how are you?",
    tone="professional",
    language="en",
):
    return {
        "rewritten_text": rewritten_text,
        "tone": tone,
        "language": language,
    }


def test_rewrite_text_success(monkeypatch):
    expected = _valid_response()

    fake_client, state = _build_fake_client(
        json.dumps(expected)
    )

    monkeypatch.setattr(
        ai_rewrite_service,
        "get_azure_openai_client",
        lambda: fake_client,
    )

    monkeypatch.setattr(
        settings,
        "AZURE_OPENAI_CHAT_DEPLOYMENT",
        "test-deployment",
    )

    result = ai_rewrite_service.rewrite_text(
        text="  hey how are you  ",
        tone="professional",
        language="en",
    )

    assert result == {
        "original_text": "hey how are you",
        "rewritten_text": "Hello, how are you?",
        "tone": "professional",
        "language": "en",
    }

    assert len(state["calls"]) == 1

    call = state["calls"][0]

    assert call["model"] == "test-deployment"
    assert call["text"]["format"]["type"] == "json_schema"
    assert call["text"]["format"]["strict"] is True


@pytest.mark.parametrize(
    ("tone", "tone_instruction"),
    [
        (
            "professional",
            "clear, professional and workplace-appropriate",
        ),
        (
            "friendly",
            "warm, natural and friendly",
        ),
        (
            "formal",
            "formal and polished",
        ),
        (
            "concise",
            "clearly and briefly",
        ),
    ],
)
def test_rewrite_text_uses_selected_tone(
    monkeypatch,
    tone,
    tone_instruction,
):
    expected = _valid_response(tone=tone)

    fake_client, state = _build_fake_client(
        json.dumps(expected)
    )

    monkeypatch.setattr(
        ai_rewrite_service,
        "get_azure_openai_client",
        lambda: fake_client,
    )

    ai_rewrite_service.rewrite_text(
        text="This is a test paragraph.",
        tone=tone,
        language="en",
    )

    system_prompt = state["calls"][0]["input"][0]["content"]

    assert tone_instruction in system_prompt


@pytest.mark.parametrize(
    ("language", "language_name"),
    [
        ("en", "English"),
        ("hi", "Hindi"),
        ("gu", "Gujarati"),
    ],
)
def test_rewrite_text_uses_selected_language(
    monkeypatch,
    language,
    language_name,
):
    expected = _valid_response(language=language)

    fake_client, state = _build_fake_client(
        json.dumps(expected)
    )

    monkeypatch.setattr(
        ai_rewrite_service,
        "get_azure_openai_client",
        lambda: fake_client,
    )

    result = ai_rewrite_service.rewrite_text(
        text="This is a test paragraph.",
        tone="professional",
        language=language,
    )

    assert result["language"] == language

    system_prompt = state["calls"][0]["input"][0]["content"]

    assert f"Write the rewritten text in {language_name}" in system_prompt


def test_rewrite_text_rejects_empty_text(monkeypatch):
    def unexpected_client_call():
        pytest.fail("Azure client should not be created.")

    monkeypatch.setattr(
        ai_rewrite_service,
        "get_azure_openai_client",
        unexpected_client_call,
    )

    with pytest.raises(
        ValueError,
        match="Text cannot be empty.",
    ):
        ai_rewrite_service.rewrite_text(
            text="   ",
            tone="professional",
            language="en",
        )


def test_rewrite_text_rejects_unsupported_tone(monkeypatch):
    def unexpected_client_call():
        pytest.fail("Azure client should not be created.")

    monkeypatch.setattr(
        ai_rewrite_service,
        "get_azure_openai_client",
        unexpected_client_call,
    )

    with pytest.raises(
        ValueError,
        match="Unsupported rewriting tone.",
    ):
        ai_rewrite_service.rewrite_text(
            text="A test paragraph.",
            tone="casual",
            language="en",
        )


def test_rewrite_text_rejects_unsupported_language(monkeypatch):
    def unexpected_client_call():
        pytest.fail("Azure client should not be created.")

    monkeypatch.setattr(
        ai_rewrite_service,
        "get_azure_openai_client",
        unexpected_client_call,
    )

    with pytest.raises(
        ValueError,
        match="Unsupported language.",
    ):
        ai_rewrite_service.rewrite_text(
            text="A test paragraph.",
            tone="professional",
            language="fr",
        )


def test_rewrite_text_rejects_empty_azure_response(monkeypatch):
    fake_client, _ = _build_fake_client("")

    monkeypatch.setattr(
        ai_rewrite_service,
        "get_azure_openai_client",
        lambda: fake_client,
    )

    with pytest.raises(
        AIProviderResponseError,
        match="empty rewrite response",
    ):
        ai_rewrite_service.rewrite_text(
            text="A test paragraph.",
            tone="professional",
            language="en",
        )


def test_rewrite_text_rejects_invalid_json(monkeypatch):
    fake_client, _ = _build_fake_client(
        '{"rewritten_text": "Incomplete response"'
    )

    monkeypatch.setattr(
        ai_rewrite_service,
        "get_azure_openai_client",
        lambda: fake_client,
    )

    with pytest.raises(
        AIProviderResponseError,
        match="invalid rewrite JSON",
    ):
        ai_rewrite_service.rewrite_text(
            text="A test paragraph.",
            tone="professional",
            language="en",
        )


def test_rewrite_text_rejects_non_object_response(monkeypatch):
    fake_client, _ = _build_fake_client(
        json.dumps(["unexpected", "list"])
    )

    monkeypatch.setattr(
        ai_rewrite_service,
        "get_azure_openai_client",
        lambda: fake_client,
    )

    with pytest.raises(
        AIProviderResponseError,
        match="invalid rewrite response",
    ):
        ai_rewrite_service.rewrite_text(
            text="A test paragraph.",
            tone="professional",
            language="en",
        )


def test_rewrite_text_rejects_empty_rewritten_text(monkeypatch):
    expected = _valid_response(rewritten_text="   ")

    fake_client, _ = _build_fake_client(
        json.dumps(expected)
    )

    monkeypatch.setattr(
        ai_rewrite_service,
        "get_azure_openai_client",
        lambda: fake_client,
    )

    with pytest.raises(
        AIProviderResponseError,
        match="empty rewritten text",
    ):
        ai_rewrite_service.rewrite_text(
            text="A test paragraph.",
            tone="professional",
            language="en",
        )


def test_rewrite_text_rejects_tone_mismatch(monkeypatch):
    expected = _valid_response(tone="friendly")

    fake_client, _ = _build_fake_client(
        json.dumps(expected)
    )

    monkeypatch.setattr(
        ai_rewrite_service,
        "get_azure_openai_client",
        lambda: fake_client,
    )

    with pytest.raises(
        AIProviderResponseError,
        match="different tone",
    ):
        ai_rewrite_service.rewrite_text(
            text="A test paragraph.",
            tone="professional",
            language="en",
        )


def test_rewrite_text_rejects_language_mismatch(monkeypatch):
    expected = _valid_response(
        rewritten_text="આ એક પરીક્ષણ છે.",
        language="gu",
    )

    fake_client, _ = _build_fake_client(
        json.dumps(expected)
    )

    monkeypatch.setattr(
        ai_rewrite_service,
        "get_azure_openai_client",
        lambda: fake_client,
    )

    with pytest.raises(
        AIProviderResponseError,
        match="different language",
    ):
        ai_rewrite_service.rewrite_text(
            text="This is a test.",
            tone="professional",
            language="en",
        )
