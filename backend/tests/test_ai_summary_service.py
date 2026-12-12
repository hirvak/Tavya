
import json
from types import SimpleNamespace

import pytest

from app.core.config import settings
from app.services import ai_summary_service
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


def test_generate_summary_success(monkeypatch):
    expected = {
        "summary": "The team discussed the project.",
        "key_points": [
            "The project deadline is Friday.",
            "Testing must be completed.",
        ],
        "action_items": [
            "Complete testing before Friday.",
        ],
        "language": "en",
    }

    fake_client, state = _build_fake_client(json.dumps(expected))

    monkeypatch.setattr(
        ai_summary_service, "get_azure_openai_client",
        lambda: fake_client,
    )
    monkeypatch.setattr(
        settings, "AZURE_OPENAI_CHAT_DEPLOYMENT",
        "test-deployment",
    )

    result = ai_summary_service.generate_summary(
        "The team discussed the project deadline.", "en"
    )

    assert result.model_dump() == expected
    assert len(state["calls"]) == 1

    call = state["calls"][0]
    assert call["model"] == "test-deployment"
    assert call["text"]["format"]["type"] == "json_schema"
    assert call["text"]["format"]["strict"] is True


@pytest.mark.parametrize(
    ("language", "language_name"),
    [
        ("en", "English"),
        ("hi", "Hindi"),
        ("gu", "Gujarati"),
    ],
)
def test_generate_summary_uses_selected_language(
    monkeypatch, language, language_name
):
    expected = {
        "summary": "Test summary",
        "key_points": [],
        "action_items": [],
        "language": language,
    }

    fake_client, state = _build_fake_client(json.dumps(expected))

    monkeypatch.setattr(
        ai_summary_service, "get_azure_openai_client",
        lambda: fake_client,
    )

    result = ai_summary_service.generate_summary(
        "This is a test transcript.", language
    )

    assert result.language == language

    system_prompt = state["calls"][0]["input"][0]["content"]
    assert f"in {language_name}" in system_prompt


def test_generate_summary_rejects_empty_transcript(monkeypatch):
    def unexpected_client_call():
        pytest.fail("Azure client should not be created.")

    monkeypatch.setattr(
        ai_summary_service, "get_azure_openai_client",
        unexpected_client_call,
    )

    with pytest.raises(ValueError, match="Transcript cannot be empty."):
        ai_summary_service.generate_summary("   ", "en")


def test_generate_summary_rejects_empty_azure_response(monkeypatch):
    fake_client, _ = _build_fake_client("")

    monkeypatch.setattr(
        ai_summary_service, "get_azure_openai_client",
        lambda: fake_client,
    )

    with pytest.raises(
        AIProviderResponseError,
        match="empty response",
    ):
        ai_summary_service.generate_summary("A test transcript.", "en")


def test_generate_summary_rejects_invalid_json(monkeypatch):
    fake_client, _ = _build_fake_client(
        '{"summary": "Missing required fields"}'
    )

    monkeypatch.setattr(
        ai_summary_service, "get_azure_openai_client",
        lambda: fake_client,
    )

    with pytest.raises(AIProviderResponseError):
        ai_summary_service.generate_summary("A test transcript.", "en")


def test_generate_summary_rejects_language_mismatch(monkeypatch):
    response_data = {
        "summary": "આ પ્રોજેક્ટ વિશે ચર્ચા થઈ.",
        "key_points": [],
        "action_items": [],
        "language": "gu",
    }

    fake_client, _ = _build_fake_client(json.dumps(response_data))

    monkeypatch.setattr(
        ai_summary_service, "get_azure_openai_client",
        lambda: fake_client,
    )

    with pytest.raises(
        AIProviderResponseError,
        match="different language",
    ):
        ai_summary_service.generate_summary(
            "The team discussed the project.", "en"
        )
