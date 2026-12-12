
import httpx
import pytest
from openai import (
    APIConnectionError,
    APIStatusError,
    APITimeoutError,
    RateLimitError,
)

from app.services.ai_errors import (
    AIProviderResponseError,
    AIProviderTimeoutError,
    AIProviderUnavailableError,
    raise_ai_provider_error,
)


def make_http_response(status_code: int) -> httpx.Response:
    request = httpx.Request(
        "POST",
        "https://example.com/openai/v1/responses",
    )
    return httpx.Response(
        status_code=status_code,
        request=request,
    )


def test_timeout_error_is_converted():
    error = APITimeoutError(request=httpx.Request("POST", "https://example.com"))

    with pytest.raises(AIProviderTimeoutError):
        raise_ai_provider_error(error)


def test_connection_error_is_converted():
    error = APIConnectionError(
        request=httpx.Request("POST", "https://example.com")
    )

    with pytest.raises(AIProviderUnavailableError):
        raise_ai_provider_error(error)


def test_rate_limit_error_is_converted():
    error = RateLimitError(
        message="Rate limit exceeded",
        response=make_http_response(429),
        body=None,
    )

    with pytest.raises(AIProviderUnavailableError):
        raise_ai_provider_error(error)


def test_server_error_is_converted():
    error = APIStatusError(
        message="Server error",
        response=make_http_response(500),
        body=None,
    )

    with pytest.raises(AIProviderUnavailableError):
        raise_ai_provider_error(error)


def test_client_error_is_converted():
    error = APIStatusError(
        message="Invalid request",
        response=make_http_response(400),
        body=None,
    )

    with pytest.raises(AIProviderResponseError):
        raise_ai_provider_error(error)


def test_unrelated_exception_is_reraised():
    error = ValueError("Unexpected local error")

    with pytest.raises(ValueError, match="Unexpected local error"):
        raise_ai_provider_error(error)
