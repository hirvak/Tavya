
import pytest

from app.core.config import settings
from app.services import azure_openai_service


def test_creates_azure_openai_client(monkeypatch):
    captured = {}

    class FakeOpenAI:
        def __init__(self, **kwargs):
            captured.update(kwargs)

    monkeypatch.setattr(
        azure_openai_service,
        "OpenAI",
        FakeOpenAI,
    )
    monkeypatch.setattr(
        settings,
        "AZURE_OPENAI_API_KEY",
        "test-api-key",
    )
    monkeypatch.setattr(
        settings,
        "AZURE_OPENAI_ENDPOINT",
        "https://test-resource.openai.azure.com",
    )
    monkeypatch.setattr(
        settings,
        "AZURE_OPENAI_TIMEOUT_SECONDS",
        45,
    )

    client = azure_openai_service.get_azure_openai_client()

    assert isinstance(client, FakeOpenAI)
    assert captured == {
        "api_key": "test-api-key",
        "base_url": "https://test-resource.openai.azure.com/openai/v1/",
        "timeout": 45,
    }


def test_handles_endpoint_with_trailing_slash(monkeypatch):
    captured = {}

    class FakeOpenAI:
        def __init__(self, **kwargs):
            captured.update(kwargs)

    monkeypatch.setattr(azure_openai_service, "OpenAI", FakeOpenAI)
    monkeypatch.setattr(settings, "AZURE_OPENAI_API_KEY", "test-api-key")
    monkeypatch.setattr(
        settings,
        "AZURE_OPENAI_ENDPOINT",
        "https://test-resource.openai.azure.com/",
    )

    azure_openai_service.get_azure_openai_client()

    assert captured["base_url"] == (
        "https://test-resource.openai.azure.com/openai/v1/"
    )


def test_raises_error_when_api_key_is_missing(monkeypatch):
    monkeypatch.setattr(settings, "AZURE_OPENAI_API_KEY", None)
    monkeypatch.setattr(
        settings,
        "AZURE_OPENAI_ENDPOINT",
        "https://test-resource.openai.azure.com",
    )

    with pytest.raises(
        RuntimeError,
        match="Azure OpenAI API key is not configured",
    ):
        azure_openai_service.get_azure_openai_client()


def test_raises_error_when_endpoint_is_missing(monkeypatch):
    monkeypatch.setattr(settings, "AZURE_OPENAI_API_KEY", "test-api-key")
    monkeypatch.setattr(settings, "AZURE_OPENAI_ENDPOINT", None)

    with pytest.raises(
        RuntimeError,
        match="Azure OpenAI endpoint is not configured",
    ):
        azure_openai_service.get_azure_openai_client()
