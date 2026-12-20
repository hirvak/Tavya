"""Service layer for per-user BYOK Azure OpenAI configuration, resolution, and testing."""

from datetime import datetime, timezone
import hmac
import json
import logging
from typing import Literal

from openai import (
    APIConnectionError,
    APIError,
    APIStatusError,
    APITimeoutError,
    RateLimitError,
)
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.ai_endpoint_validation import (
    EndpointValidationError,
    validate_azure_openai_endpoint,
    verify_endpoint_public_dns,
)
from app.core.config import settings
from app.core.encryption import (
    CredentialDecryptionError,
    EncryptionConfigError,
    decrypt_api_key,
    encrypt_api_key,
    extract_api_key_last4,
    format_masked_api_key,
)
from app.models.knowledge_chunk import KnowledgeChunk
from app.models.recording import Recording
from app.models.transcription import Transcription
from app.models.user_ai_config import UserAIConfig
from app.schemas.ai_config import (
    DEFAULT_CHAT_DEPLOYMENT_SUGGESTION,
    DEFAULT_EMBEDDING_DEPLOYMENT_SUGGESTION,
    UserAIConfigTestRequest,
    UserAIConfigUpdateRequest,
)
from app.services.ai_errors import AIWorkspaceLockedError, UserAIConfigError
from app.services.azure_openai_service import (
    ResolvedAzureOpenAIConfig,
    compute_embedding_profile_hash,
    get_azure_openai_client,
    get_default_openai_config,
)
from app.services.embedding_service import EMBEDDING_DIMENSIONS

logger = logging.getLogger(__name__)

_CONNECTION_TEST_JSON_SCHEMA = {
    "type": "object",
    "properties": {
        "status": {
            "type": "string",
            "enum": ["ok"],
        },
    },
    "required": ["status"],
    "additionalProperties": False,
}


def _has_complete_custom_config(config: UserAIConfig | None) -> bool:
    if config is None:
        return False
    return bool(
        config.azure_openai_endpoint
        and config.encrypted_api_key
        and config.chat_deployment
        and config.embedding_deployment
    )


def is_default_openai_available() -> bool:
    """Return True when Tavya's server default Azure OpenAI credentials are configured."""
    return bool(
        settings.AZURE_OPENAI_API_KEY
        and settings.AZURE_OPENAI_ENDPOINT
        and settings.AZURE_OPENAI_CHAT_DEPLOYMENT
        and settings.AZURE_OPENAI_EMBEDDING_DEPLOYMENT
    )


def compute_ai_access_status(
    config: UserAIConfig | None,
    *,
    verify_saved_credentials: bool = True,
) -> tuple[bool, str | None, Literal["unset", "default", "custom"]]:
    """
    Determine whether AI Workspace and AI endpoints are unlocked for this config.

    Rules:
    - No selected provider (config is None or selected_provider is None) -> locked ('unset').
    - 'default' -> unlocked immediately iff server default Azure OpenAI credentials are set.
    - 'custom' (BYOK) -> unlocked iff complete config exists, last_test_status == 'valid',
      endpoint validates cleanly, and the encrypted key decrypts cleanly.
    """
    if config is None or config.selected_provider is None:
        return (
            False,
            "Select an AI provider (Tavya Default AI or your own verified Azure OpenAI key) in Settings to unlock AI Workspace.",
            "unset",
        )

    if config.selected_provider == "default":
        if is_default_openai_available():
            return True, None, "default"
        return (
            False,
            "Tavya Default AI credentials are not configured on this server. Configure your own Azure OpenAI key in Settings to unlock AI Workspace.",
            "default",
        )

    if not _has_complete_custom_config(config):
        return (
            False,
            "Your Azure OpenAI BYOK configuration is incomplete. Save your credentials and run Test Connection in Settings to unlock AI Workspace.",
            "custom",
        )

    if config.last_test_status == "invalid":
        return (
            False,
            "Your saved Azure OpenAI credentials failed verification or are invalid. Update and verify them with Test Connection in Settings.",
            "custom",
        )

    if config.last_test_status != "valid":
        return (
            False,
            "Your Azure OpenAI credentials are saved, but Test Connection must succeed before AI Workspace unlocks.",
            "custom",
        )

    if verify_saved_credentials:
        assert config.azure_openai_endpoint is not None
        assert config.encrypted_api_key is not None
        try:
            validate_azure_openai_endpoint(config.azure_openai_endpoint)
            decrypt_api_key(config.encrypted_api_key, user_id=config.user_id)
        except (EndpointValidationError, EncryptionConfigError, CredentialDecryptionError):
            return (
                False,
                "Your saved Azure OpenAI credentials are currently unavailable. Re-save and verify them in Settings or switch to Tavya Default AI.",
                "custom",
            )

    return True, None, "custom"


def _compute_embedding_compatibility(
    db: Session,
    *,
    user_id: int,
    config: UserAIConfig | None,
) -> dict:
    """Summarize whether the user's indexed chunks match their active embedding profile."""
    if config is not None and config.selected_provider == "custom" and _has_complete_custom_config(config):
        current_provider: Literal["unset", "default", "custom"] = "custom"
        current_deployment = config.embedding_deployment or DEFAULT_EMBEDDING_DEPLOYMENT_SUGGESTION
        current_endpoint = config.azure_openai_endpoint or ""
    elif config is not None and config.selected_provider == "default":
        current_provider = "default"
        current_deployment = settings.AZURE_OPENAI_EMBEDDING_DEPLOYMENT
        current_endpoint = settings.AZURE_OPENAI_ENDPOINT or ""
    else:
        current_provider = "unset"
        current_deployment = settings.AZURE_OPENAI_EMBEDDING_DEPLOYMENT
        current_endpoint = settings.AZURE_OPENAI_ENDPOINT or ""

    active_profile_hash = compute_embedding_profile_hash(
        "custom" if current_provider == "custom" else "default",
        current_endpoint,
        current_deployment,
    )

    total_chunks = (
        db.query(func.count(KnowledgeChunk.id))
        .filter(KnowledgeChunk.user_id == user_id)
        .scalar()
    ) or 0

    if total_chunks == 0 or current_provider == "unset":
        matching_chunks = 0 if total_chunks == 0 else total_chunks
    elif current_provider == "default":
        matching_chunks = (
            db.query(func.count(KnowledgeChunk.id))
            .filter(
                KnowledgeChunk.user_id == user_id,
                KnowledgeChunk.embedding_provider == "default",
                (
                    (KnowledgeChunk.embedding_profile_hash == active_profile_hash)
                    | (
                        KnowledgeChunk.embedding_profile_hash.is_(None)
                        & (
                            KnowledgeChunk.embedding_model.is_(None)
                            | (KnowledgeChunk.embedding_model == current_deployment)
                        )
                    )
                ),
            )
            .scalar()
        ) or 0
    else:
        matching_chunks = (
            db.query(func.count(KnowledgeChunk.id))
            .filter(
                KnowledgeChunk.user_id == user_id,
                KnowledgeChunk.embedding_provider == "custom",
                KnowledgeChunk.embedding_profile_hash == active_profile_hash,
            )
            .scalar()
        ) or 0

    outdated_chunks = 0 if current_provider == "unset" else max(0, total_chunks - matching_chunks)

    failed_transcripts_count = (
        db.query(func.count(Transcription.id))
        .join(Recording, Transcription.recording_id == Recording.id)
        .filter(
            Recording.user_id == user_id,
            Transcription.status == "completed",
            Transcription.indexing_status == "failed",
        )
        .scalar()
    ) or 0

    return {
        "total_chunks": total_chunks,
        "matching_chunks": matching_chunks,
        "outdated_chunks": outdated_chunks,
        "needs_reindex": outdated_chunks > 0,
        "failed_transcripts_count": failed_transcripts_count,
        "current_provider": current_provider,
        "current_embedding_deployment": current_deployment,
    }


def _serialize_user_ai_config(
    db: Session,
    *,
    user_id: int,
    config: UserAIConfig | None,
) -> dict:
    has_custom = _has_complete_custom_config(config)
    unlocked, lock_reason, mode = compute_ai_access_status(config)
    use_custom = mode == "custom"
    default_available = is_default_openai_available()

    return {
        "mode": mode,
        "selected_provider": config.selected_provider if config else None,
        "ai_access_unlocked": unlocked,
        "ai_lock_reason": lock_reason,
        "use_custom_openai": use_custom,
        "has_custom_config": has_custom,
        "has_saved_api_key": bool(config and config.encrypted_api_key),
        "azure_openai_endpoint": config.azure_openai_endpoint if config else None,
        "masked_api_key": (
            format_masked_api_key(config.api_key_last4)
            if config and config.encrypted_api_key
            else None
        ),
        "chat_deployment": config.chat_deployment if config else None,
        "embedding_deployment": config.embedding_deployment if config else None,
        "default_suggestions": {
            "chat_deployment": DEFAULT_CHAT_DEPLOYMENT_SUGGESTION,
            "embedding_deployment": DEFAULT_EMBEDDING_DEPLOYMENT_SUGGESTION,
        },
        "default_available": default_available,
        "last_tested_at": config.last_tested_at if config else None,
        "last_test_status": config.last_test_status if config else None,
        "updated_at": config.updated_at if config else None,
        "embedding_status": _compute_embedding_compatibility(
            db,
            user_id=user_id,
            config=config,
        ),
    }


def get_user_ai_config_status(db: Session, user_id: int) -> dict:
    """Fetch masked BYOK status and embedding compatibility summary for one user."""
    config = (
        db.query(UserAIConfig)
        .filter(UserAIConfig.user_id == user_id)
        .first()
    )
    return _serialize_user_ai_config(db, user_id=user_id, config=config)


def is_ai_provider_unset(db: Session, user_id: int) -> bool:
    """Return True when the user has not selected any AI provider yet ('unset')."""
    config = (
        db.query(UserAIConfig)
        .filter(UserAIConfig.user_id == user_id)
        .first()
    )
    return config is None or config.selected_provider is None


def should_queue_background_indexing(db: Session, user_id: int) -> bool:
    """
    Return True when background indexing should be queued for this user's content.

    When the user's AI provider selection is still 'unset' (selected_provider IS NULL)
    or uses an unverified/invalidated custom BYOK key, ordinary note creation and
    transcript completion leave indexing_status unset so we do not create spurious
    failed indexing jobs. Once a valid provider is configured, existing unindexed
    content remains eligible for background re-indexing.
    """
    config = (
        db.query(UserAIConfig)
        .filter(UserAIConfig.user_id == user_id)
        .first()
    )
    if config is None or config.selected_provider is None:
        return False
    if config.selected_provider == "custom" and config.last_test_status != "valid":
        return False
    return True


def invalidate_user_byok_status(db: Session, user_id: int) -> None:
    """Mark a user's active BYOK configuration invalid after a runtime auth/deployment error."""
    config = (
        db.query(UserAIConfig)
        .filter(UserAIConfig.user_id == user_id)
        .first()
    )
    if config is not None and config.selected_provider == "custom":
        config.last_test_status = "invalid"
        try:
            db.commit()
        except Exception:
            db.rollback()


def handle_runtime_byok_failure(db: Session, user_id: int, exc: Exception) -> None:
    """Invalidate saved BYOK status if a runtime provider error indicates rejected/missing BYOK."""
    if (
        getattr(exc, "source", None) == "custom"
        and getattr(exc, "status_code", None) in {401, 403, 404}
    ):
        invalidate_user_byok_status(db, user_id)


def resolve_custom_openai_config_if_enabled(
    db: Session,
    user_id: int,
) -> ResolvedAzureOpenAIConfig | None:
    """
    Resolve the user's custom BYOK config when custom BYOK is selected and verified,
    or return None when Tavya Default AI is explicitly selected and configured.

    Raises AIWorkspaceLockedError if no AI provider is unlocked yet, if Tavya Default
    is unavailable, or if BYOK is selected without passing Test Connection.
    """
    config = (
        db.query(UserAIConfig)
        .filter(UserAIConfig.user_id == user_id)
        .first()
    )
    if config is None or config.selected_provider is None:
        _, reason, _ = compute_ai_access_status(config, verify_saved_credentials=False)
        raise AIWorkspaceLockedError(
            reason or "Select an AI provider in Settings to unlock AI features."
        )

    if config.selected_provider == "default":
        if not is_default_openai_available():
            raise AIWorkspaceLockedError(
                "Tavya Default AI credentials are not configured on this server."
            )
        return None

    return resolve_user_openai_config(db, user_id)


def resolve_user_openai_config(
    db: Session,
    user_id: int,
) -> ResolvedAzureOpenAIConfig:
    """
    Resolve the active Azure OpenAI credentials for a user after enforcing unlock rules.

    Strict isolation and no-fallback guarantee:
    - When selected_provider is None -> raises AIWorkspaceLockedError.
    - When selected_provider == 'custom' -> requires complete config + last_test_status == 'valid';
      never falls back to Tavya default.
    - When selected_provider == 'default' -> requires server default credentials configured.
    """
    config = (
        db.query(UserAIConfig)
        .filter(UserAIConfig.user_id == user_id)
        .first()
    )

    if config is None or config.selected_provider is None:
        _, reason, _ = compute_ai_access_status(config, verify_saved_credentials=False)
        raise AIWorkspaceLockedError(
            reason or "Select an AI provider in Settings to unlock AI features."
        )

    if config.selected_provider == "default":
        if not is_default_openai_available():
            raise AIWorkspaceLockedError(
                "Tavya Default AI credentials are not configured on this server."
            )
        return get_default_openai_config()

    if not _has_complete_custom_config(config):
        raise AIWorkspaceLockedError(
            "Your custom Azure OpenAI configuration is incomplete. "
            "Update your credentials and run Test Connection in Settings."
        )

    if config.last_test_status == "invalid":
        raise AIWorkspaceLockedError(
            "Your saved Azure OpenAI credentials failed verification or are invalid. "
            "Update and verify them with Test Connection in Settings."
        )

    if config.last_test_status != "valid":
        raise AIWorkspaceLockedError(
            "Your Azure OpenAI credentials are saved, but Test Connection must succeed before unlocking AI Workspace."
        )

    assert config.azure_openai_endpoint is not None
    assert config.encrypted_api_key is not None
    assert config.chat_deployment is not None
    assert config.embedding_deployment is not None

    try:
        normalized_endpoint = validate_azure_openai_endpoint(
            config.azure_openai_endpoint
        )
    except EndpointValidationError as exc:
        raise UserAIConfigError(str(exc)) from exc

    try:
        api_key = decrypt_api_key(config.encrypted_api_key, user_id=user_id)
    except (EncryptionConfigError, CredentialDecryptionError) as exc:
        logger.warning(
            "Unable to decrypt custom AI credentials for user_id=%s (%s)",
            user_id,
            type(exc).__name__,
        )
        raise UserAIConfigError(
            "Unable to read your saved Azure OpenAI credentials. "
            "Re-save and verify your API key in Settings or switch to Tavya default."
        ) from exc

    return ResolvedAzureOpenAIConfig(
        api_key=api_key,
        endpoint=normalized_endpoint,
        chat_deployment=config.chat_deployment,
        embedding_deployment=config.embedding_deployment,
        timeout_seconds=settings.AZURE_OPENAI_TIMEOUT_SECONDS,
        source="custom",
        embedding_profile_hash=compute_embedding_profile_hash(
            "custom",
            normalized_endpoint,
            config.embedding_deployment,
        ),
    )


def save_user_ai_config(
    db: Session,
    *,
    user_id: int,
    payload: UserAIConfigUpdateRequest,
) -> dict:
    """Create or update a user's encrypted BYOK Azure OpenAI configuration."""
    normalized_endpoint = verify_endpoint_public_dns(
        payload.azure_openai_endpoint,
        require_resolution=False,
    )

    config = (
        db.query(UserAIConfig)
        .filter(UserAIConfig.user_id == user_id)
        .first()
    )

    if payload.azure_openai_api_key is not None:
        encrypted_key = encrypt_api_key(
            payload.azure_openai_api_key,
            user_id=user_id,
        )
        key_last4 = extract_api_key_last4(payload.azure_openai_api_key)
    elif config is not None and config.encrypted_api_key:
        encrypted_key = config.encrypted_api_key
        key_last4 = config.api_key_last4
    else:
        raise ValueError("Azure OpenAI API key is required.")

    selected_provider = "custom" if payload.use_custom_openai else "default"

    if config is None:
        config = UserAIConfig(
            user_id=user_id,
            selected_provider=selected_provider,
            use_custom_openai=payload.use_custom_openai,
            azure_openai_endpoint=normalized_endpoint,
            encrypted_api_key=encrypted_key,
            api_key_last4=key_last4,
            chat_deployment=payload.chat_deployment,
            embedding_deployment=payload.embedding_deployment,
        )
        db.add(config)
    else:
        credentials_changed = (
            config.azure_openai_endpoint != normalized_endpoint
            or config.chat_deployment != payload.chat_deployment
            or config.embedding_deployment != payload.embedding_deployment
            or payload.azure_openai_api_key is not None
        )
        config.selected_provider = selected_provider
        config.use_custom_openai = payload.use_custom_openai
        config.azure_openai_endpoint = normalized_endpoint
        config.encrypted_api_key = encrypted_key
        config.api_key_last4 = key_last4
        config.chat_deployment = payload.chat_deployment
        config.embedding_deployment = payload.embedding_deployment
        if credentials_changed:
            config.last_tested_at = None
            config.last_test_status = None

    try:
        db.commit()
        db.refresh(config)
    except Exception:
        db.rollback()
        raise

    return _serialize_user_ai_config(db, user_id=user_id, config=config)


def update_user_ai_mode(
    db: Session,
    *,
    user_id: int,
    use_custom_openai: bool | None = None,
    mode: Literal["default", "custom"] | None = None,
) -> dict:
    """Switch between Tavya default credentials and saved custom BYOK credentials."""
    if mode is not None:
        target_provider: Literal["default", "custom"] = mode
    elif use_custom_openai is not None:
        target_provider = "custom" if use_custom_openai else "default"
    else:
        raise ValueError("Provider mode is required.")

    target_custom = target_provider == "custom"

    config = (
        db.query(UserAIConfig)
        .filter(UserAIConfig.user_id == user_id)
        .first()
    )

    if target_custom and not _has_complete_custom_config(config):
        raise ValueError(
            "Save a complete Azure OpenAI endpoint, API key, chat deployment, "
            "and embedding deployment before enabling BYOK mode."
        )

    if config is None:
        config = UserAIConfig(
            user_id=user_id,
            selected_provider="default",
            use_custom_openai=False,
        )
        db.add(config)
        try:
            db.commit()
            db.refresh(config)
        except Exception:
            db.rollback()
            raise
    elif (
        config.selected_provider != target_provider
        or config.use_custom_openai != target_custom
    ):
        config.selected_provider = target_provider
        config.use_custom_openai = target_custom
        try:
            db.commit()
            db.refresh(config)
        except Exception:
            db.rollback()
            raise

    return _serialize_user_ai_config(db, user_id=user_id, config=config)


def delete_user_ai_config(db: Session, *, user_id: int) -> dict:
    """Remove a user's saved BYOK credentials and revert to Tavya default mode."""
    config = (
        db.query(UserAIConfig)
        .filter(UserAIConfig.user_id == user_id)
        .first()
    )

    if config is not None:
        try:
            db.delete(config)
            db.commit()
        except Exception:
            db.rollback()
            raise

    return _serialize_user_ai_config(db, user_id=user_id, config=None)


def _format_openai_test_error(exc: Exception, *, operation: str) -> str:
    """Produce a safe, secret-free diagnostic error message for connection tests."""
    if isinstance(exc, APITimeoutError):
        return f"{operation} timed out while waiting for Azure OpenAI."

    if isinstance(exc, RateLimitError):
        return f"{operation} was rate-limited by your Azure OpenAI resource (HTTP 429)."

    if isinstance(exc, APIConnectionError):
        return f"Could not connect to the Azure OpenAI endpoint during {operation.lower()}."

    if isinstance(exc, APIStatusError):
        code = getattr(exc, "status_code", None)
        if code in {401, 403}:
            return f"Authentication failed ({code}): verify your API key and resource access."
        if code == 404:
            return f"{operation} deployment was not found on this endpoint (404)."
        if code == 400:
            return (
                f"Your {operation.lower()} deployment rejected the request (400). "
                "Verify it supports Azure OpenAI v1 Responses API structured JSON output."
                if "Chat" in operation
                else f"Embedding deployment rejected the request (400)."
            )
        return f"Azure OpenAI returned HTTP {code} during {operation.lower()}."

    if isinstance(exc, APIError):
        return f"Azure OpenAI reported an error during {operation.lower()}."

    return f"{operation} failed unexpectedly."


def test_user_ai_connection(
    db: Session,
    *,
    user_id: int,
    payload: UserAIConfigTestRequest,
) -> dict:
    """
    Validate custom Azure OpenAI credentials by exercising both capabilities
    required by Tavya:
    1. Responses API + strict JSON-schema structured outputs on chat_deployment.
    2. Embeddings API + 3,072-dimension verification on embedding_deployment.

    Never falls back to Tavya's default configuration.
    """
    saved = (
        db.query(UserAIConfig)
        .filter(UserAIConfig.user_id == user_id)
        .first()
    )

    using_saved_credentials = False

    if payload.azure_openai_endpoint is not None:
        raw_endpoint = payload.azure_openai_endpoint
    elif saved and saved.azure_openai_endpoint:
        raw_endpoint = saved.azure_openai_endpoint
    else:
        raise ValueError("Azure OpenAI endpoint is required to test connection.")

    if payload.chat_deployment is not None:
        chat_deployment = payload.chat_deployment
    elif saved and saved.chat_deployment:
        chat_deployment = saved.chat_deployment
    else:
        chat_deployment = DEFAULT_CHAT_DEPLOYMENT_SUGGESTION

    if payload.embedding_deployment is not None:
        embedding_deployment = payload.embedding_deployment
    elif saved and saved.embedding_deployment:
        embedding_deployment = saved.embedding_deployment
    else:
        embedding_deployment = DEFAULT_EMBEDDING_DEPLOYMENT_SUGGESTION

    if payload.azure_openai_api_key is not None:
        raw_api_key = payload.azure_openai_api_key
    elif saved and saved.encrypted_api_key:
        raw_api_key = decrypt_api_key(saved.encrypted_api_key, user_id=user_id)
    else:
        raise ValueError("Azure OpenAI API key is required to test connection.")

    normalized_endpoint = verify_endpoint_public_dns(
        raw_endpoint,
        require_resolution=True,
    )

    if (
        saved is not None
        and _has_complete_custom_config(saved)
        and saved.azure_openai_endpoint == normalized_endpoint
        and saved.chat_deployment == chat_deployment
        and saved.embedding_deployment == embedding_deployment
    ):
        if payload.azure_openai_api_key is None:
            using_saved_credentials = True
        else:
            try:
                saved_plaintext = decrypt_api_key(
                    saved.encrypted_api_key,
                    user_id=user_id,
                )
                using_saved_credentials = hmac.compare_digest(
                    saved_plaintext,
                    raw_api_key,
                )
            except (EncryptionConfigError, CredentialDecryptionError):
                using_saved_credentials = False

    runtime_config = ResolvedAzureOpenAIConfig(
        api_key=raw_api_key,
        endpoint=normalized_endpoint,
        chat_deployment=chat_deployment,
        embedding_deployment=embedding_deployment,
        timeout_seconds=min(settings.AZURE_OPENAI_TIMEOUT_SECONDS, 30),
        source="custom",
        embedding_profile_hash=compute_embedding_profile_hash(
            "custom",
            normalized_endpoint,
            embedding_deployment,
        ),
    )

    client = get_azure_openai_client(runtime_config)

    chat_ok = False
    responses_api_ok = False
    structured_output_ok = False
    embedding_ok = False
    embedding_dimensions: int | None = None
    messages: list[str] = []
    auth_or_network_failed = False

    try:
        try:
            chat_response = client.responses.create(
                model=chat_deployment,
                input=[
                    {
                        "role": "system",
                        "content": (
                            "Return only valid JSON matching the schema with "
                            'status set to "ok".'
                        ),
                    },
                    {
                        "role": "user",
                        "content": "Tavya connection verification.",
                    },
                ],
                text={
                    "format": {
                        "type": "json_schema",
                        "name": "tavya_connection_check",
                        "strict": True,
                        "schema": _CONNECTION_TEST_JSON_SCHEMA,
                    }
                },
                max_output_tokens=32,
            )
            responses_api_ok = True
            raw_output = getattr(chat_response, "output_text", None) or ""
            parsed = json.loads(raw_output)
            if isinstance(parsed, dict) and parsed.get("status") == "ok":
                structured_output_ok = True
                chat_ok = True
            else:
                messages.append(
                    "Chat deployment responded, but structured JSON output validation failed."
                )
        except json.JSONDecodeError:
            messages.append(
                "Chat deployment responded, but did not return valid structured JSON."
            )
        except APIStatusError as exc:
            if getattr(exc, "status_code", None) in {401, 403}:
                auth_or_network_failed = True
            messages.append(_format_openai_test_error(exc, operation="Chat deployment"))
        except (APIConnectionError, APITimeoutError, RateLimitError, APIError) as exc:
            if isinstance(exc, APIConnectionError):
                auth_or_network_failed = True
            messages.append(_format_openai_test_error(exc, operation="Chat deployment"))

        if not auth_or_network_failed:
            try:
                emb_response = client.embeddings.create(
                    model=embedding_deployment,
                    input="Tavya connection verification.",
                )
                vector = emb_response.data[0].embedding if emb_response.data else []
                embedding_dimensions = len(vector)
                if embedding_dimensions == EMBEDDING_DIMENSIONS:
                    embedding_ok = True
                else:
                    messages.append(
                        f"Embedding deployment returned {embedding_dimensions} dimensions, "
                        f"but Tavya requires {EMBEDDING_DIMENSIONS} (e.g. text-embedding-3-large)."
                    )
            except (APIStatusError, APIConnectionError, APITimeoutError, RateLimitError, APIError) as exc:
                messages.append(
                    _format_openai_test_error(exc, operation="Embedding deployment")
                )
            except (IndexError, AttributeError, TypeError):
                messages.append(
                    "Embedding deployment returned an unexpected empty response."
                )
    finally:
        close_fn = getattr(client, "close", None)
        if callable(close_fn):
            try:
                close_fn()
            except Exception:
                pass

    success = chat_ok and structured_output_ok and embedding_ok
    tested_at = datetime.now(timezone.utc)
    summary_message = (
        "Connection verified: Responses API structured outputs and 3,072-dim embeddings succeeded."
        if success
        else " ".join(messages) or "Azure OpenAI connection test failed."
    )

    if saved is not None and using_saved_credentials:
        saved.last_tested_at = tested_at
        saved.last_test_status = "valid" if success else "invalid"
        try:
            db.commit()
        except Exception:
            db.rollback()
            raise

    return {
        "success": success,
        "tested_source": "saved" if using_saved_credentials else "custom_input",
        "chat_ok": chat_ok,
        "responses_api_ok": responses_api_ok,
        "structured_output_ok": structured_output_ok,
        "embedding_ok": embedding_ok,
        "embedding_dimensions": embedding_dimensions,
        "expected_embedding_dimensions": EMBEDDING_DIMENSIONS,
        "message": summary_message,
        "tested_at": tested_at,
    }
