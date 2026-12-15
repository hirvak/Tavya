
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


def test_translate_texts_batches_deduplicates_and_skips_same_language(
    monkeypatch,
    configured_translator,
):
    batches_sent: list[list[str]] = []

    def fake_urlopen(request, timeout):
        body = json.loads(request.data.decode("utf-8"))
        texts = [entry["text"] for entry in body]
        batches_sent.append(texts)
        return FakeResponse(
            [
                {
                    "detectedLanguage": {"language": "en", "score": 1.0},
                    "translations": [{"text": f"HI:{text}", "to": "hi"}],
                }
                for text in texts
            ]
        )

    monkeypatch.setattr(translation_service, "urlopen", fake_urlopen)

    results = translation_service.translate_texts(
        texts=["Alpha", "Beta", "Alpha"],
        target_language="hi",
    )
    assert batches_sent == [["Alpha", "Beta"]]
    assert [r["translated_text"] for r in results] == ["HI:Alpha", "HI:Beta", "HI:Alpha"]

    # Same-language skips network calls completely.
    batches_sent.clear()
    identity = translation_service.translate_texts(
        texts=["One", "Two"],
        source_language="en",
        target_language="en",
    )
    assert batches_sent == []
    assert [r["translated_text"] for r in identity] == ["One", "Two"]


@pytest.mark.parametrize(
    ("kwargs", "expected_message"),
    [
        ({"batch_size": 0}, "batch_size must be a positive integer."),
        ({"batch_size": -1}, "batch_size must be a positive integer."),
        ({"batch_size": True}, "batch_size must be a positive integer."),
        ({"batch_size": 1.5}, "batch_size must be a positive integer."),
        ({"batch_size": None}, "batch_size must be a positive integer."),
        ({"batch_size": "5"}, "batch_size must be a positive integer."),
        ({"max_batch_chars": 0}, "max_batch_chars must be a positive integer."),
        ({"max_batch_chars": -10}, "max_batch_chars must be a positive integer."),
        ({"max_batch_chars": False}, "max_batch_chars must be a positive integer."),
        ({"max_batch_chars": 100.5}, "max_batch_chars must be a positive integer."),
        ({"max_batch_chars": None}, "max_batch_chars must be a positive integer."),
        ({"max_batch_chars": "500"}, "max_batch_chars must be a positive integer."),
    ],
)
def test_iter_translation_batches_rejects_invalid_batch_bounds_eagerly(
    kwargs,
    expected_message,
):
    with pytest.raises(ValueError, match=expected_message):
        translation_service.iter_translation_batches(
            texts=["Hello"],
            target_language="hi",
            **kwargs,
        )


def test_request_translation_handles_transport_errors_without_catching_bugs(
    monkeypatch,
    configured_translator,
):
    from http.client import RemoteDisconnected
    import errno
    import socket
    import ssl

    # 1. URLError wrapping TimeoutError maps consistently to AIProviderTimeoutError.
    monkeypatch.setattr(
        translation_service,
        "urlopen",
        lambda req, timeout: (_ for _ in ()).throw(URLError(TimeoutError("connect timed out"))),
    )
    with pytest.raises(AIProviderTimeoutError):
        translation_service.translate_text(text="Hello", target_language="hi")

    # 2. Transport-layer connection/HTTP/TLS/DNS/network OSError failures map to AIProviderUnavailableError.
    for transport_exc in (
        RemoteDisconnected("Remote end closed connection"),
        ConnectionResetError("Connection reset by peer"),
        ssl.SSLError("TLS handshake failure"),
        socket.gaierror("DNS lookup failed"),
        OSError(errno.ENETUNREACH, "Network is unreachable"),
    ):
        monkeypatch.setattr(
            translation_service,
            "urlopen",
            lambda req, timeout, exc=transport_exc: (_ for _ in ()).throw(exc),
        )
        with pytest.raises(AIProviderUnavailableError):
            translation_service.translate_text(text="Hello", target_language="hi")

    # 3. Unrelated programming errors must propagate untouched.
    monkeypatch.setattr(
        translation_service,
        "urlopen",
        lambda req, timeout: (_ for _ in ()).throw(TypeError("unexpected internal bug")),
    )
    with pytest.raises(TypeError, match="unexpected internal bug"):
        translation_service.translate_text(text="Hello", target_language="hi")


def test_iter_translation_batches_rejects_text_exceeding_max_batch_chars():
    with pytest.raises(ValueError, match="max_batch_chars \\(10 characters\\)"):
        translation_service.iter_translation_batches(
            texts=["Short", "This text is too long"],
            target_language="hi",
            max_batch_chars=10,
        )
