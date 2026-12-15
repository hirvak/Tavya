
import json
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import httpx
import pytest
from openai import APIConnectionError, APIStatusError

from app.schemas.ai_notes import (
    AINoteRequest,
    AINoteResponse,
)
from app.services.ai_errors import (
    AIProviderResponseError,
    AIProviderUnavailableError,
)
from app.services.ai_notes_service import (
    NOTE_INSTRUCTIONS,
    generate_ai_notes,
)


def create_mock_response(
    note_type="detailed",
    language="en",
    title="Test Notes",
    content="This is generated test content.",
):
    return SimpleNamespace(
        output_text=json.dumps({
            "title": title,
            "content": content,
            "note_type": note_type,
            "language": language,
        })
    )


@pytest.mark.parametrize(
    "note_type",
    ["detailed", "meeting", "study"],
)
def test_generate_ai_notes_success_for_all_types(note_type):
    request = AINoteRequest(
        note_type=note_type,
        language="en",
    )

    mock_client = MagicMock()
    mock_client.responses.create.return_value = (
        create_mock_response(note_type=note_type)
    )

    with patch(
        "app.services.ai_notes_service.get_azure_openai_client",
        return_value=mock_client,
    ):
        result = generate_ai_notes(
            transcript="This is a sample transcript.",
            request=request,
        )

    assert isinstance(result, AINoteResponse)
    assert result.note_type == note_type
    assert result.language == "en"
    assert result.title == "Test Notes"
    assert result.content == "This is generated test content."

    mock_client.responses.create.assert_called_once()


@pytest.mark.parametrize(
    "language",
    ["en", "hi", "gu"],
)
def test_generate_ai_notes_supports_all_languages(language):
    request = AINoteRequest(
        note_type="detailed",
        language=language,
    )

    mock_client = MagicMock()
    mock_client.responses.create.return_value = (
        create_mock_response(language=language)
    )

    with patch(
        "app.services.ai_notes_service.get_azure_openai_client",
        return_value=mock_client,
    ):
        result = generate_ai_notes(
            transcript="Sample transcript.",
            request=request,
        )

    assert result.language == language


def test_generate_ai_notes_rejects_empty_transcript():
    request = AINoteRequest(
        note_type="detailed",
        language="en",
    )

    with patch(
        "app.services.ai_notes_service.get_azure_openai_client"
    ) as mock_client:
        with pytest.raises(
            ValueError,
            match="Transcript cannot be empty.",
        ):
            generate_ai_notes(
                transcript="   ",
                request=request,
            )

    mock_client.assert_not_called()


def test_generate_ai_notes_rejects_empty_azure_response():
    request = AINoteRequest(
        note_type="detailed",
        language="en",
    )

    mock_client = MagicMock()
    mock_client.responses.create.return_value = (
        SimpleNamespace(output_text="")
    )

    with patch(
        "app.services.ai_notes_service.get_azure_openai_client",
        return_value=mock_client,
    ):
        with pytest.raises(
            AIProviderResponseError,
            match="empty notes response",
        ):
            generate_ai_notes(
                transcript="Sample transcript.",
                request=request,
            )


def test_generate_ai_notes_rejects_invalid_json():
    request = AINoteRequest(
        note_type="detailed",
        language="en",
    )

    mock_client = MagicMock()
    mock_client.responses.create.return_value = (
        SimpleNamespace(output_text="invalid json")
    )

    with patch(
        "app.services.ai_notes_service.get_azure_openai_client",
        return_value=mock_client,
    ):
        with pytest.raises(
            AIProviderResponseError,
            match="invalid notes response",
        ):
            generate_ai_notes(
                transcript="Sample transcript.",
                request=request,
            )


def test_generate_ai_notes_rejects_language_mismatch():
    request = AINoteRequest(
        note_type="detailed",
        language="en",
    )

    mock_client = MagicMock()
    mock_client.responses.create.return_value = (
        create_mock_response(language="hi")
    )

    with patch(
        "app.services.ai_notes_service.get_azure_openai_client",
        return_value=mock_client,
    ):
        with pytest.raises(
            AIProviderResponseError,
            match="different language than requested",
        ):
            generate_ai_notes(
                transcript="Sample transcript.",
                request=request,
            )


def test_generate_ai_notes_rejects_note_type_mismatch():
    request = AINoteRequest(
        note_type="meeting",
        language="en",
    )

    mock_client = MagicMock()
    mock_client.responses.create.return_value = (
        create_mock_response(note_type="study")
    )

    with patch(
        "app.services.ai_notes_service.get_azure_openai_client",
        return_value=mock_client,
    ):
        with pytest.raises(
            AIProviderResponseError,
            match="different note type than requested",
        ):
            generate_ai_notes(
                transcript="Sample transcript.",
                request=request,
            )


def test_generate_ai_notes_preserves_custom_title():
    request = AINoteRequest(
        note_type="study",
        language="en",
        title="  My Custom Title  ",
    )

    mock_client = MagicMock()
    mock_client.responses.create.return_value = (
        create_mock_response(
            note_type="study",
            title="AI Generated Title",
        )
    )

    with patch(
        "app.services.ai_notes_service.get_azure_openai_client",
        return_value=mock_client,
    ):
        result = generate_ai_notes(
            transcript="Sample study transcript.",
            request=request,
        )

    assert result.title == "My Custom Title"


def test_generate_ai_notes_handles_provider_connection_error():
    request = AINoteRequest(
        note_type="detailed",
        language="en",
    )

    mock_client = MagicMock()

    mock_client.responses.create.side_effect = APIConnectionError(
        request=httpx.Request(
            "POST",
            "https://example.com",
        )
    )

    with patch(
        "app.services.ai_notes_service.get_azure_openai_client",
        return_value=mock_client,
    ):
        with pytest.raises(AIProviderUnavailableError):
            generate_ai_notes(
                transcript="Sample transcript.",
                request=request,
            )


def test_meeting_notes_pins_schema_and_allows_no_decision_transcripts():
    request = AINoteRequest(
        note_type="meeting",
        language="en",
    )

    mock_client = MagicMock()
    mock_client.responses.create.return_value = create_mock_response(
        note_type="meeting",
        language="en",
        title="Brief Introduction",
        content=(
            "## Discussion Points\n"
            "- Participants greeted each other.\n\n"
            "## Decisions & Action Items\n"
            "- No formal decisions, action items, or pending tasks were mentioned."
        ),
    )

    with patch(
        "app.services.ai_notes_service.get_azure_openai_client",
        return_value=mock_client,
    ):
        result = generate_ai_notes(
            transcript="Hello Sejal here. Hello, how are you?",
            request=request,
        )

    assert result.note_type == "meeting"
    assert result.language == "en"

    call_kwargs = mock_client.responses.create.call_args.kwargs
    schema = call_kwargs["text"]["format"]["schema"]
    assert schema["properties"]["note_type"]["enum"] == ["meeting"]
    assert schema["properties"]["language"]["enum"] == ["en"]

    system_msg = call_kwargs["input"][0]["content"]
    assert 'Set "note_type" to "meeting" and "language" to "en".' in system_msg
    assert "still generate valid non-empty meeting notes" in system_msg
    assert "Do not invent decisions or tasks." in system_msg


@pytest.mark.parametrize(
    ("note_type", "expected_phrase"),
    [
        (
            "detailed",
            "Create detailed, well-organized notes. Use meaningful headings, explanations, important concepts, and key takeaways.",
        ),
        (
            "study",
            "Create student-friendly study notes. Organize the content by topic, include definitions, explanations, important points, and revision-friendly takeaways.",
        ),
    ],
)
def test_detailed_and_study_instructions_preserved_and_pinned(
    note_type,
    expected_phrase,
):
    assert NOTE_INSTRUCTIONS[note_type] == expected_phrase
    request = AINoteRequest(note_type=note_type, language="hi")

    mock_client = MagicMock()
    mock_client.responses.create.return_value = create_mock_response(
        note_type=note_type,
        language="hi",
    )

    with patch(
        "app.services.ai_notes_service.get_azure_openai_client",
        return_value=mock_client,
    ):
        generate_ai_notes(
            transcript="Sample lecture transcript.",
            request=request,
        )

    call_kwargs = mock_client.responses.create.call_args.kwargs
    schema = call_kwargs["text"]["format"]["schema"]
    assert schema["properties"]["note_type"]["enum"] == [note_type]
    assert schema["properties"]["language"]["enum"] == ["hi"]
    assert expected_phrase in call_kwargs["input"][0]["content"]


def test_ai_notes_logs_safe_diagnostics_without_leaking_transcript(caplog):
    secret_transcript = "Confidential board discussion about Project Apollo"
    request = AINoteRequest(note_type="meeting", language="en")

    # 1. ValidationError (empty content returned by model)
    validation_client = MagicMock()
    validation_client.responses.create.return_value = create_mock_response(
        note_type="meeting",
        language="en",
        content="   ",
    )
    caplog.clear()
    with caplog.at_level("WARNING"):
        with patch(
            "app.services.ai_notes_service.get_azure_openai_client",
            return_value=validation_client,
        ):
            with pytest.raises(AIProviderResponseError):
                generate_ai_notes(
                    transcript=secret_transcript,
                    request=request,
                )

    assert "AI notes schema validation failed for note_type=meeting language=en" in caplog.text
    assert "content:" in caplog.text
    assert secret_transcript not in caplog.text

    # 2. Empty output_text (e.g., structured refusal)
    empty_client = MagicMock()
    empty_client.responses.create.return_value = SimpleNamespace(output_text="")
    caplog.clear()
    with caplog.at_level("WARNING"):
        with patch(
            "app.services.ai_notes_service.get_azure_openai_client",
            return_value=empty_client,
        ):
            with pytest.raises(AIProviderResponseError):
                generate_ai_notes(
                    transcript=secret_transcript,
                    request=request,
                )

    assert "AI notes empty output_text for note_type=meeting language=en" in caplog.text
    assert secret_transcript not in caplog.text

    # 3. 4xx provider error logs safe status metadata only
    status_client = MagicMock()
    status_client.responses.create.side_effect = APIStatusError(
        message="Sensitive upstream prompt detail",
        response=httpx.Response(
            status_code=400,
            request=httpx.Request("POST", "https://example.com"),
        ),
        body={"error": {"message": "Sensitive upstream prompt detail"}},
    )
    caplog.clear()
    with caplog.at_level("WARNING"):
        with patch(
            "app.services.ai_notes_service.get_azure_openai_client",
            return_value=status_client,
        ):
            with pytest.raises(AIProviderResponseError):
                generate_ai_notes(
                    transcript=secret_transcript,
                    request=request,
                )

    assert "status_code=400 error_type=APIStatusError" in caplog.text
    assert secret_transcript not in caplog.text
    assert "Sensitive upstream prompt detail" not in caplog.text
