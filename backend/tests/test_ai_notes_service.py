
import json
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import httpx
import pytest
from openai import APIConnectionError

from app.schemas.ai_notes import (
    AINoteRequest,
    AINoteResponse,
)
from app.services.ai_errors import (
    AIProviderResponseError,
    AIProviderUnavailableError,
)
from app.services.ai_notes_service import generate_ai_notes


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
