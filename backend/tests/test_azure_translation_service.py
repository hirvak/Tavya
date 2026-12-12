
import io
import json
from urllib.error import HTTPError, URLError

import pytest

from app.core.config import settings
from app.services.ai_errors import (
    AIProviderResponseError,
    AIProviderTimeoutError,
    AIProviderUnavailableError,
)
from app.services import azure_translation_service as translation_service


# ---------------------------------------------------------
# Helpers
# ---------------------------------------------------------

class FakeResponse:
    """Mock HTTP response returned by urlopen."""

    def __init__(self, data):
        self.data = data

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_value, traceback):
        return False

    def read(self):
        if isinstance(self.data, bytes):
            return self.data

        return json.dumps(self.data).encode("utf-8")


def valid_azure_response(
    translated_text="નમસ્તે",
    target_language="gu",
    detected_language="en",
):
    return [
        {
            "detectedLanguage": {
                "language": detected_language,
                "score": 1.0,
            },
            "translations": [
                {
                    "text": translated_text,
                    "to": target_language,
                }
            ],
        }
    ]


@pytest.fixture
def configured_translator(monkeypatch):
    """Configure fake Azure credentials for tests."""

    monkeypatch.setattr(
        settings,
        "AZURE_TRANSLATOR_KEY",
        "fake-test-key",
    )
    monkeypatch.setattr(
        settings,
        "AZURE_TRANSLATOR_ENDPOINT",
        "https://example-translator.test",
    )
    monkeypatch.setattr(
        settings,
        "AZURE_TRANSLATOR_REGION",
        None,
    )


# ---------------------------------------------------------
# Successful translation
# ---------------------------------------------------------

def test_translate_text_success(
    monkeypatch,
    configured_translator,
):
    monkeypatch.setattr(
        translation_service,
        "urlopen",
        lambda request, timeout: FakeResponse(
            valid_azure_response()
        ),
    )

    result = translation_service.translate_text(
        text="Hello",
        source_language="en",
        target_language="gu",
    )

    assert result == {
        "original_text": "Hello",
        "translated_text": "નમસ્તે",
        "source_language": "en",
        "target_language": "gu",
    }


def test_translate_text_builds_correct_request(
    monkeypatch,
    configured_translator,
):
    captured = {}

    def fake_urlopen(request, timeout):
        captured["url"] = request.full_url
        captured["body"] = json.loads(
            request.data.decode("utf-8")
        )
        captured["headers"] = request.headers
        captured["timeout"] = timeout

        return FakeResponse(valid_azure_response())

    monkeypatch.setattr(
        translation_service,
        "urlopen",
        fake_urlopen,
    )

    translation_service.translate_text(
        text="Hello",
        source_language="en",
        target_language="gu",
    )

    assert "to=gu" in captured["url"]
    assert "from=en" in captured["url"]
    assert captured["body"] == [{"text": "Hello"}]
    assert captured["timeout"] == 30
    assert (
        captured["headers"]["Ocp-apim-subscription-key"]
        == "fake-test-key"
    )


def test_translate_text_auto_detects_source_language(
    monkeypatch,
    configured_translator,
):
    monkeypatch.setattr(
        translation_service,
        "urlopen",
        lambda request, timeout: FakeResponse(
            valid_azure_response(
                detected_language="en"
            )
        ),
    )

    result = translation_service.translate_text(
        text="Hello",
        target_language="gu",
    )

    assert result["source_language"] == "en"
    assert result["target_language"] == "gu"


def test_translate_text_strips_input(
    monkeypatch,
    configured_translator,
):
    monkeypatch.setattr(
        translation_service,
        "urlopen",
        lambda request, timeout: FakeResponse(
            valid_azure_response()
        ),
    )

    result = translation_service.translate_text(
        text="  Hello  ",
        source_language="en",
        target_language="gu",
    )

    assert result["original_text"] == "Hello"


# ---------------------------------------------------------
# Same-language translation
# ---------------------------------------------------------

def test_same_language_translation_skips_api_call(
    monkeypatch,
    configured_translator,
):
    def unexpected_urlopen(*args, **kwargs):
        pytest.fail("Azure API should not be called.")

    monkeypatch.setattr(
        translation_service,
        "urlopen",
        unexpected_urlopen,
    )

    result = translation_service.translate_text(
        text="Hello",
        source_language="en",
        target_language="en",
    )

    assert result["original_text"] == "Hello"
    assert result["translated_text"] == "Hello"
    assert result["source_language"] == "en"
    assert result["target_language"] == "en"


# ---------------------------------------------------------
# Input validation
# ---------------------------------------------------------

@pytest.mark.parametrize(
    "text",
    ["", "   ", "\n\t"],
)
def test_translate_text_rejects_empty_text(text):
    with pytest.raises(ValueError, match="Text cannot be empty"):
        translation_service.translate_text(
            text=text,
            source_language="en",
            target_language="gu",
        )


def test_translate_text_rejects_oversized_text():
    with pytest.raises(ValueError, match="cannot exceed"):
        translation_service.translate_text(
            text="a" * 5001,
            source_language="en",
            target_language="gu",
        )


def test_translate_text_rejects_unsupported_target_language():
    with pytest.raises(ValueError, match="Unsupported target language"):
        translation_service.translate_text(
            text="Hello",
            source_language="en",
            target_language="fr",
        )


def test_translate_text_rejects_unsupported_source_language():
    with pytest.raises(ValueError, match="Unsupported source language"):
        translation_service.translate_text(
            text="Hello",
            source_language="fr",
            target_language="gu",
        )


# ---------------------------------------------------------
# Credential validation
# ---------------------------------------------------------

def test_translate_text_rejects_missing_api_key(monkeypatch):
    monkeypatch.setattr(
        settings,
        "AZURE_TRANSLATOR_KEY",
        None,
    )
    monkeypatch.setattr(
        settings,
        "AZURE_TRANSLATOR_ENDPOINT",
        "https://example-translator.test",
    )

    with pytest.raises(AIProviderUnavailableError):
        translation_service.translate_text(
            text="Hello",
            source_language="en",
            target_language="gu",
        )


def test_translate_text_rejects_missing_endpoint(monkeypatch):
    monkeypatch.setattr(
        settings,
        "AZURE_TRANSLATOR_KEY",
        "fake-test-key",
    )
    monkeypatch.setattr(
        settings,
        "AZURE_TRANSLATOR_ENDPOINT",
        None,
    )

    with pytest.raises(AIProviderUnavailableError):
        translation_service.translate_text(
            text="Hello",
            source_language="en",
            target_language="gu",
        )


# ---------------------------------------------------------
# HTTP errors
# ---------------------------------------------------------

@pytest.mark.parametrize(
    ("status_code", "expected_exception"),
    [
        (400, AIProviderResponseError),
        (401, AIProviderResponseError),
        (429, AIProviderUnavailableError),
        (500, AIProviderUnavailableError),
        (503, AIProviderUnavailableError),
        (408, AIProviderTimeoutError),
    ],
)
def test_translate_text_handles_http_errors(
    monkeypatch,
    configured_translator,
    status_code,
    expected_exception,
):
    def fake_urlopen(request, timeout):
        raise HTTPError(
            url=request.full_url,
            code=status_code,
            msg="Test error",
            hdrs=None,
            fp=io.BytesIO(b'{"error":"test"}'),
        )

    monkeypatch.setattr(
        translation_service,
        "urlopen",
        fake_urlopen,
    )

    with pytest.raises(expected_exception):
        translation_service.translate_text(
            text="Hello",
            source_language="en",
            target_language="gu",
        )


# ---------------------------------------------------------
# Network errors and timeouts
# ---------------------------------------------------------

def test_translate_text_handles_connection_error(
    monkeypatch,
    configured_translator,
):
    def fake_urlopen(request, timeout):
        raise URLError("Connection failed")

    monkeypatch.setattr(
        translation_service,
        "urlopen",
        fake_urlopen,
    )

    with pytest.raises(AIProviderUnavailableError):
        translation_service.translate_text(
            text="Hello",
            source_language="en",
            target_language="gu",
        )


def test_translate_text_handles_timeout(
    monkeypatch,
    configured_translator,
):
    def fake_urlopen(request, timeout):
        raise TimeoutError("Request timed out")

    monkeypatch.setattr(
        translation_service,
        "urlopen",
        fake_urlopen,
    )

    with pytest.raises(AIProviderTimeoutError):
        translation_service.translate_text(
            text="Hello",
            source_language="en",
            target_language="gu",
        )


# ---------------------------------------------------------
# Invalid Azure responses
# ---------------------------------------------------------

def test_translate_text_handles_invalid_json(
    monkeypatch,
    configured_translator,
):
    monkeypatch.setattr(
        translation_service,
        "urlopen",
        lambda request, timeout: FakeResponse(b"invalid json"),
    )

    with pytest.raises(AIProviderResponseError):
        translation_service.translate_text(
            text="Hello",
            source_language="en",
            target_language="gu",
        )


@pytest.mark.parametrize(
    "response_data",
    [
        {},
        [],
        None,
        [{"unexpected": "response"}],
        [{"translations": []}],
        [{"translations": [{"text": "", "to": "gu"}]}],
        [{"translations": [{"text": "Hello", "to": "en"}]}],
        [
            {
                "detectedLanguage": "invalid",
                "translations": [
                    {"text": "નમસ્તે", "to": "gu"}
                ],
            }
        ],
        [
            {
                "detectedLanguage": {"language": "fr"},
                "translations": [
                    {"text": "નમસ્તે", "to": "gu"}
                ],
            }
        ],
    ],
)
def test_translate_text_rejects_invalid_provider_responses(
    monkeypatch,
    configured_translator,
    response_data,
):
    monkeypatch.setattr(
        translation_service,
        "urlopen",
        lambda request, timeout: FakeResponse(response_data),
    )

    with pytest.raises(AIProviderResponseError):
        translation_service.translate_text(
            text="Hello",
            source_language=None,
            target_language="gu",
        )
    