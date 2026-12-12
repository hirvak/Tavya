
from openai import (
    APIConnectionError,
    APIError,
    APIStatusError,
    APITimeoutError,
    RateLimitError,
)


class AIProviderResponseError(Exception):
    """Raised when the AI provider returns an empty or invalid response."""


class AIProviderUnavailableError(Exception):
    """Raised when the AI provider is unavailable or cannot process a request."""


class AIProviderTimeoutError(Exception):
    """Raised when a request to the AI provider times out."""


def raise_ai_provider_error(error: Exception) -> None:
    """
    Convert OpenAI SDK exceptions into application-specific exceptions.

    The original exception is preserved as the cause for internal debugging.
    """

    if isinstance(error, APITimeoutError):
        raise AIProviderTimeoutError(
            "The AI service request timed out."
        ) from error

    if isinstance(error, RateLimitError):
        raise AIProviderUnavailableError(
            "The AI service is temporarily rate-limited."
        ) from error

    if isinstance(error, APIConnectionError):
        raise AIProviderUnavailableError(
            "Could not connect to the AI service."
        ) from error

    if isinstance(error, APIStatusError):
        if error.status_code == 429 or error.status_code >= 500:
            raise AIProviderUnavailableError(
                "The AI service is temporarily unavailable."
            ) from error

        raise AIProviderResponseError(
            "The AI service rejected the request."
        ) from error

    if isinstance(error, APIError):
        raise AIProviderUnavailableError(
            "An error occurred while communicating with the AI service."
        ) from error

    raise error
