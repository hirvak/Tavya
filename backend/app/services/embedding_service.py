
"""Batched Azure OpenAI embedding generation with client reuse, backoff, and validation."""

from contextlib import nullcontext
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
import random
import time

from openai import (
    APIConnectionError,
    APIError,
    APIStatusError,
    APITimeoutError,
    OpenAI,
    RateLimitError,
)

from app.core.config import settings
from app.services.ai_errors import (
    AIProviderResponseError,
    UserAIConfigError,
    raise_ai_provider_error,
)
from app.services.azure_openai_service import (
    ResolvedAzureOpenAIConfig,
    get_active_openai_config,
    get_azure_openai_client,
    use_openai_config,
)

EMBEDDING_DIMENSIONS = 3072
DEFAULT_EMBEDDING_BATCH_SIZE = 16
DEFAULT_EMBEDDING_BATCH_MAX_CHARS = 24000
EMBEDDING_MAX_RETRY_ATTEMPTS = 4
EMBEDDING_BASE_BACKOFF_SECONDS = 1.0
EMBEDDING_MAX_BACKOFF_SECONDS = 20.0
_MAX_RETRY_AFTER_SECONDS = 60.0

_FATAL_HTTP_STATUS_CODES = frozenset({400, 401, 403, 404, 422})


def iter_embedding_batches(
    texts: list[str],
    *,
    max_batch_size: int = DEFAULT_EMBEDDING_BATCH_SIZE,
    max_batch_chars: int = DEFAULT_EMBEDDING_BATCH_MAX_CHARS,
) -> list[list[str]]:
    """Group non-empty texts into bounded batches by count and total character budget."""
    if max_batch_size <= 0:
        raise ValueError("max_batch_size must be positive.")
    if max_batch_chars <= 0:
        raise ValueError("max_batch_chars must be positive.")

    batches: list[list[str]] = []
    current_batch: list[str] = []
    current_chars = 0

    for item in texts:
        item_len = len(item)
        if current_batch and (
            len(current_batch) >= max_batch_size
            or current_chars + item_len > max_batch_chars
        ):
            batches.append(current_batch)
            current_batch = []
            current_chars = 0

        current_batch.append(item)
        current_chars += item_len

    if current_batch:
        batches.append(current_batch)

    return batches


def _extract_retry_after_seconds(exc: APIError) -> float | None:
    """Parse Retry-After / retry-after-ms headers if provided by Azure OpenAI."""
    response = getattr(exc, "response", None)
    headers = getattr(response, "headers", None)
    if headers is None:
        return None

    retry_ms = headers.get("retry-after-ms")
    if retry_ms is not None:
        try:
            parsed_ms = float(str(retry_ms).strip()) / 1000.0
            if parsed_ms > 0:
                return min(_MAX_RETRY_AFTER_SECONDS, max(0.05, parsed_ms))
        except ValueError:
            pass

    retry_after = headers.get("retry-after")
    if retry_after is None:
        return None

    raw = str(retry_after).strip()
    if not raw:
        return None

    try:
        seconds = float(raw)
        if seconds > 0:
            return min(_MAX_RETRY_AFTER_SECONDS, max(0.05, seconds))
    except ValueError:
        pass

    try:
        target_dt = parsedate_to_datetime(raw)
        if target_dt.tzinfo is None:
            target_dt = target_dt.replace(tzinfo=timezone.utc)
        delta = (target_dt - datetime.now(timezone.utc)).total_seconds()
        if delta > 0:
            return min(_MAX_RETRY_AFTER_SECONDS, max(0.05, delta))
    except (TypeError, ValueError):
        pass

    return None


def _compute_retry_delay_seconds(exc: APIError, attempt: int) -> float:
    """Compute Retry-After delay or bounded exponential backoff with jitter."""
    header_delay = _extract_retry_after_seconds(exc)
    if header_delay is not None:
        return header_delay

    exp_delay = min(
        EMBEDDING_MAX_BACKOFF_SECONDS,
        EMBEDDING_BASE_BACKOFF_SECONDS * (2**attempt),
    )
    jitter = random.uniform(0.0, 0.5 * exp_delay)
    return min(EMBEDDING_MAX_BACKOFF_SECONDS, exp_delay + jitter)


def _is_retryable_embedding_error(exc: APIError) -> bool:
    """Return True only for rate limits, timeouts, connection drops, and 5xx errors."""
    if isinstance(exc, (RateLimitError, APITimeoutError, APIConnectionError)):
        return True

    if isinstance(exc, APIStatusError):
        status_code = getattr(exc, "status_code", None)
        if status_code in _FATAL_HTTP_STATUS_CODES:
            return False
        if status_code == 429 or (status_code is not None and status_code >= 500):
            return True
        return False

    return False


def _order_and_validate_embeddings(
    response_data: object,
    *,
    expected_count: int,
    is_custom: bool,
) -> list[list[float]]:
    """Verify embedding count, response index ordering, and 3,072 dimensions."""
    if not isinstance(response_data, list) or len(response_data) != expected_count:
        msg = (
            f"Expected {expected_count} embedding(s), received "
            f"{len(response_data) if isinstance(response_data, list) else 'invalid data'}."
        )
        if is_custom:
            raise AIProviderResponseError(msg)
        raise RuntimeError(msg)

    raw_indices = [getattr(item, "index", None) for item in response_data]
    if all(isinstance(idx, int) and not isinstance(idx, bool) for idx in raw_indices):
        if set(raw_indices) != set(range(expected_count)):
            msg = "Embedding response indices do not match requested batch."
            if is_custom:
                raise AIProviderResponseError(msg)
            raise RuntimeError(msg)
        ordered_items = sorted(response_data, key=lambda item: item.index)
    elif all(idx is None for idx in raw_indices):
        ordered_items = response_data
    else:
        msg = "Embedding response contained inconsistent item indices."
        if is_custom:
            raise AIProviderResponseError(msg)
        raise RuntimeError(msg)

    vectors: list[list[float]] = []
    for item in ordered_items:
        embedding = getattr(item, "embedding", None)
        if not isinstance(embedding, list) or len(embedding) != EMBEDDING_DIMENSIONS:
            actual_dims = len(embedding) if isinstance(embedding, list) else 0
            msg = (
                f"Expected {EMBEDDING_DIMENSIONS} dimensions, "
                f"received {actual_dims}."
            )
            if is_custom:
                raise UserAIConfigError(msg)
            raise RuntimeError(msg)
        vectors.append(embedding)

    return vectors


def generate_embeddings_batch(
    texts: list[str],
    *,
    openai_config: ResolvedAzureOpenAIConfig | None = None,
    client: OpenAI | None = None,
    max_batch_size: int = DEFAULT_EMBEDDING_BATCH_SIZE,
    max_batch_chars: int = DEFAULT_EMBEDDING_BATCH_MAX_CHARS,
    max_attempts: int = EMBEDDING_MAX_RETRY_ATTEMPTS,
) -> list[list[float]]:
    """
    Generate 3,072-dimensional embeddings in bounded batches while reusing one
    Azure OpenAI client, honoring Retry-After headers, and failing fast on
    fatal configuration/authentication/deployment/dimension errors.
    """
    if not texts:
        return []

    cleaned_texts: list[str] = []
    for item in texts:
        if not isinstance(item, str) or not item.strip():
            raise ValueError("Text cannot be empty.")
        cleaned_texts.append(item.strip())

    active_config = openai_config or get_active_openai_config()
    is_custom = active_config is not None and active_config.source == "custom"
    deployment = (
        active_config.embedding_deployment
        if active_config is not None
        else settings.AZURE_OPENAI_EMBEDDING_DEPLOYMENT
    )

    if not deployment:
        if is_custom:
            raise UserAIConfigError(
                "Custom Azure OpenAI embedding deployment is not configured."
            )
        raise RuntimeError(
            "Azure OpenAI embedding deployment is not configured."
        )

    owns_client = client is None
    active_client = client
    if active_client is None:
        active_client = (
            get_azure_openai_client(active_config)
            if active_config is not None
            else get_azure_openai_client()
        )

    batches = iter_embedding_batches(
        cleaned_texts,
        max_batch_size=max_batch_size,
        max_batch_chars=max_batch_chars,
    )

    results: list[list[float]] = []
    ctx = (
        use_openai_config(active_config)
        if active_config is not None and get_active_openai_config() is not active_config
        else nullcontext()
    )

    try:
        with ctx:
            for batch in batches:
                batch_input: str | list[str] = batch[0] if len(batch) == 1 else batch
                last_exc: APIError | None = None

                for attempt in range(max_attempts):
                    try:
                        response = active_client.embeddings.create(
                            model=deployment,
                            input=batch_input,
                        )
                        batch_vectors = _order_and_validate_embeddings(
                            getattr(response, "data", None),
                            expected_count=len(batch),
                            is_custom=is_custom,
                        )
                        results.extend(batch_vectors)
                        last_exc = None
                        break
                    except (UserAIConfigError, ValueError):
                        raise
                    except APIError as exc:
                        last_exc = exc
                        if (
                            not _is_retryable_embedding_error(exc)
                            or attempt >= max_attempts - 1
                        ):
                            break
                        delay = _compute_retry_delay_seconds(exc, attempt)
                        time.sleep(delay)

                if last_exc is not None:
                    if is_custom:
                        raise_ai_provider_error(last_exc, source="custom")
                    raise_ai_provider_error(last_exc, source="default")
    finally:
        if owns_client:
            close_fn = getattr(active_client, "close", None)
            if callable(close_fn):
                try:
                    close_fn()
                except Exception:
                    pass

    return results


def generate_embedding(
    text: str,
    *,
    openai_config: ResolvedAzureOpenAIConfig | None = None,
    client: OpenAI | None = None,
) -> list[float]:
    """Generate a single 3,072-dimensional embedding using Azure OpenAI."""
    if not text or not text.strip():
        raise ValueError("Text cannot be empty.")

    return generate_embeddings_batch(
        [text],
        openai_config=openai_config,
        client=client,
        max_batch_size=1,
    )[0]
