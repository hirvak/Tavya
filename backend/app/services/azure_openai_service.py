
"""Azure OpenAI client factory and BYOK credential/profile helpers."""

from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass
import hashlib
from typing import Iterator, Literal

from openai import DefaultHttpxClient, OpenAI

from app.core.ai_endpoint_validation import verify_endpoint_public_dns
from app.core.config import settings
from app.services.ai_errors import UserAIConfigError

OpenAIConfigSource = Literal["default", "custom"]

_active_user_openai_config: ContextVar["ResolvedAzureOpenAIConfig | None"] = (
    ContextVar("active_user_openai_config", default=None)
)


@dataclass(frozen=True, slots=True)
class ResolvedAzureOpenAIConfig:
    """Resolved per-request Azure OpenAI runtime credentials and deployments."""

    api_key: str
    endpoint: str
    chat_deployment: str
    embedding_deployment: str
    timeout_seconds: int
    source: OpenAIConfigSource
    embedding_profile_hash: str


def compute_embedding_profile_hash(
    source: OpenAIConfigSource,
    endpoint: str,
    embedding_deployment: str,
) -> str:
    """
    Compute a deterministic hash identifying an embedding model/resource profile.

    Excludes the API key so rotating credentials on the same resource and
    deployment does not invalidate existing indexed chunks.
    """
    normalized_endpoint = endpoint.strip().rstrip("/").lower()
    normalized_deployment = embedding_deployment.strip()
    canonical = f"{source}|{normalized_endpoint}|{normalized_deployment}"
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def get_active_openai_config() -> ResolvedAzureOpenAIConfig | None:
    """Return the request/worker-scoped Azure OpenAI config if set."""
    return _active_user_openai_config.get()


@contextmanager
def use_openai_config(
    openai_config: ResolvedAzureOpenAIConfig | None,
) -> Iterator[None]:
    """Scope a resolved Azure OpenAI configuration to the current execution context."""
    token = _active_user_openai_config.set(openai_config)
    try:
        yield
    finally:
        _active_user_openai_config.reset(token)


def resolve_embedding_metadata(
    openai_config: ResolvedAzureOpenAIConfig | None = None,
) -> tuple[OpenAIConfigSource, str, str]:
    """
    Return (embedding_provider, embedding_model, embedding_profile_hash)
    for the supplied or active runtime configuration.
    """
    active = openai_config or get_active_openai_config()
    if active is not None:
        return (
            active.source,
            active.embedding_deployment,
            active.embedding_profile_hash,
        )

    endpoint = (settings.AZURE_OPENAI_ENDPOINT or "").rstrip("/")
    deployment = settings.AZURE_OPENAI_EMBEDDING_DEPLOYMENT
    return (
        "default",
        deployment,
        compute_embedding_profile_hash("default", endpoint, deployment),
    )


def get_default_openai_config() -> ResolvedAzureOpenAIConfig:
    """Build ResolvedAzureOpenAIConfig from global server environment settings."""
    if not settings.AZURE_OPENAI_API_KEY:
        raise RuntimeError("Azure OpenAI API key is not configured.")

    if not settings.AZURE_OPENAI_ENDPOINT:
        raise RuntimeError("Azure OpenAI endpoint is not configured.")

    if not settings.AZURE_OPENAI_CHAT_DEPLOYMENT:
        raise RuntimeError("Azure OpenAI chat deployment is not configured.")

    if not settings.AZURE_OPENAI_EMBEDDING_DEPLOYMENT:
        raise RuntimeError(
            "Azure OpenAI embedding deployment is not configured."
        )

    normalized_endpoint = settings.AZURE_OPENAI_ENDPOINT.rstrip("/")
    return ResolvedAzureOpenAIConfig(
        api_key=settings.AZURE_OPENAI_API_KEY,
        endpoint=normalized_endpoint,
        chat_deployment=settings.AZURE_OPENAI_CHAT_DEPLOYMENT,
        embedding_deployment=settings.AZURE_OPENAI_EMBEDDING_DEPLOYMENT,
        timeout_seconds=settings.AZURE_OPENAI_TIMEOUT_SECONDS,
        source="default",
        embedding_profile_hash=compute_embedding_profile_hash(
            "default",
            normalized_endpoint,
            settings.AZURE_OPENAI_EMBEDDING_DEPLOYMENT,
        ),
    )


def get_azure_openai_client(
    openai_config: ResolvedAzureOpenAIConfig | None = None,
) -> OpenAI:
    """
    Create an Azure OpenAI client using the Azure v1 endpoint.

    Uses the explicitly supplied openai_config or the active ContextVar config
    if set; otherwise falls back to global server settings (preserving existing
    caller and test behavior). When a custom BYOK config is active, verifies
    DNS/SSRF safety and disables HTTP redirects.
    """
    effective_config = (
        openai_config
        if openai_config is not None
        else _active_user_openai_config.get()
    )

    if effective_config is None:
        if not settings.AZURE_OPENAI_API_KEY:
            raise RuntimeError("Azure OpenAI API key is not configured.")

        if not settings.AZURE_OPENAI_ENDPOINT:
            raise RuntimeError("Azure OpenAI endpoint is not configured.")

        base_url = (
            f"{settings.AZURE_OPENAI_ENDPOINT.rstrip('/')}/openai/v1/"
        )

        return OpenAI(
            api_key=settings.AZURE_OPENAI_API_KEY,
            base_url=base_url,
            timeout=settings.AZURE_OPENAI_TIMEOUT_SECONDS,
        )

    if not effective_config.api_key:
        if effective_config.source == "custom":
            raise UserAIConfigError("Custom Azure OpenAI API key is missing.")
        raise RuntimeError("Azure OpenAI API key is not configured.")

    if not effective_config.endpoint:
        if effective_config.source == "custom":
            raise UserAIConfigError("Custom Azure OpenAI endpoint is missing.")
        raise RuntimeError("Azure OpenAI endpoint is not configured.")

    endpoint = effective_config.endpoint.rstrip("/")
    if effective_config.source == "custom":
        try:
            endpoint = verify_endpoint_public_dns(
                endpoint,
                require_resolution=True,
            )
        except ValueError as exc:
            raise UserAIConfigError(str(exc)) from exc

        return OpenAI(
            api_key=effective_config.api_key,
            base_url=f"{endpoint}/openai/v1/",
            timeout=effective_config.timeout_seconds,
            http_client=DefaultHttpxClient(
                follow_redirects=False,
                timeout=effective_config.timeout_seconds,
            ),
        )

    return OpenAI(
        api_key=effective_config.api_key,
        base_url=f"{endpoint}/openai/v1/",
        timeout=effective_config.timeout_seconds,
    )


def close_openai_client(client: object | None) -> None:
    """Safely close a short-lived OpenAI/httpx client if it exposes close()."""
    close_fn = getattr(client, "close", None)
    if callable(close_fn):
        try:
            close_fn()
        except Exception:
            pass
