
from openai import (
    APIConnectionError,
    APIError,
    APIStatusError,
    APITimeoutError,
    RateLimitError,
)


class _AIProviderError(Exception):
    """Base error for Azure OpenAI provider failures with origin tracking."""

    def __init__(
        self,
        message: str,
        *,
        source: str | None = None,
        status_code: int | None = None,
    ):
        super().__init__(message)
        self.source = source
        self.status_code = status_code


class AIProviderResponseError(_AIProviderError):
    """Raised when the AI provider returns an empty or invalid response."""


class AIProviderUnavailableError(_AIProviderError):
    """Raised when the AI provider is unavailable or cannot process a request."""


class AIProviderTimeoutError(_AIProviderError):
    """Raised when a request to the AI provider times out."""


class UserAIConfigError(Exception):
    """Raised when a user's custom BYOK AI configuration is incomplete or invalid."""


class AIWorkspaceLockedError(UserAIConfigError):
    """Raised when AI access is locked because no valid AI provider is unlocked."""


def sanitize_indexing_error(exc: Exception) -> str:
    """Map knowledge-indexing exceptions to safe, secret-free status messages."""
    if isinstance(exc, UserAIConfigError):
        return str(exc)[:500]
    if isinstance(exc, (AIProviderTimeoutError, AIProviderUnavailableError, AIProviderResponseError)):
        return str(exc)[:500]
    if isinstance(exc, ValueError):
        return str(exc)[:500]
    return "Knowledge indexing failed. Verify your AI configuration and retry."


def raise_ai_provider_error(
    error: Exception,
    *,
    source: str | None = None,
) -> None:
    """
    Convert OpenAI SDK exceptions into application-specific exceptions.

    The original exception is preserved as the cause for internal debugging.
    """
    resolved_source = source
    if resolved_source is None:
        from app.services.azure_openai_service import get_active_openai_config

        active = get_active_openai_config()
        resolved_source = active.source if active is not None else "default"

    is_custom = resolved_source == "custom"

    if isinstance(error, APITimeoutError):
        raise AIProviderTimeoutError(
            "Your custom Azure OpenAI request timed out."
            if is_custom
            else "The AI service request timed out.",
            source=resolved_source,
        ) from error

    if isinstance(error, RateLimitError):
        raise AIProviderUnavailableError(
            "Your custom Azure OpenAI resource is rate-limited (HTTP 429)."
            if is_custom
            else "The AI service is temporarily rate-limited.",
            source=resolved_source,
        ) from error

    if isinstance(error, APIConnectionError):
        raise AIProviderUnavailableError(
            "Could not connect to your custom Azure OpenAI endpoint."
            if is_custom
            else "Could not connect to the AI service.",
            source=resolved_source,
        ) from error

    if isinstance(error, APIStatusError):
        status_code = getattr(error, "status_code", None)
        if status_code == 429 or (status_code is not None and status_code >= 500):
            raise AIProviderUnavailableError(
                f"Your custom Azure OpenAI resource returned HTTP {status_code}."
                if is_custom
                else "The AI service is temporarily unavailable.",
                source=resolved_source,
                status_code=status_code,
            ) from error

        if is_custom:
            if status_code in {401, 403}:
                raise AIProviderResponseError(
                    f"Your custom Azure OpenAI API key was rejected (HTTP {status_code}). "
                    "Check your credentials in Settings.",
                    source=resolved_source,
                    status_code=status_code,
                ) from error
            if status_code == 404:
                raise AIProviderResponseError(
                    "Your custom Azure OpenAI deployment was not found (HTTP 404). "
                    "Check the deployment name and endpoint in Settings.",
                    source=resolved_source,
                    status_code=status_code,
                ) from error
            raise AIProviderResponseError(
                f"Your custom Azure OpenAI deployment rejected the request (HTTP {status_code}).",
                source=resolved_source,
                status_code=status_code,
            ) from error

        raise AIProviderResponseError(
            "The AI service rejected the request.",
            source=resolved_source,
            status_code=status_code,
        ) from error

    if isinstance(error, APIError):
        raise AIProviderUnavailableError(
            "An error occurred while communicating with your custom Azure OpenAI resource."
            if is_custom
            else "An error occurred while communicating with the AI service.",
            source=resolved_source,
        ) from error

    raise error
