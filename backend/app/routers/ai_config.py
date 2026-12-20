"""Authenticated API endpoints for per-user Bring Your Own Key (BYOK) AI settings."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.ai_endpoint_validation import EndpointValidationError
from app.core.encryption import CredentialDecryptionError, EncryptionConfigError
from app.core.rate_limit import rate_limit_user
from app.db import get_db
from app.dependencies import get_current_user
from app.models.user import User
from app.schemas.ai_config import (
    KnowledgeReindexJobResponse,
    UserAIConfigModeRequest,
    UserAIConfigResponse,
    UserAIConfigTestRequest,
    UserAIConfigTestResponse,
    UserAIConfigUpdateRequest,
    UserKnowledgeReindexRequest,
)
from app.services.ai_config_service import (
    delete_user_ai_config,
    get_user_ai_config_status,
    save_user_ai_config,
    test_user_ai_connection,
    update_user_ai_mode,
)
from app.services.ai_errors import AIWorkspaceLockedError, UserAIConfigError
from app.services.knowledge_service import (
    enqueue_user_reindex_job,
    get_latest_reindex_job,
)

router = APIRouter(
    prefix="/settings/ai",
    tags=["AI Settings"],
)


@router.get(
    "",
    response_model=UserAIConfigResponse,
)
def get_ai_settings(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return the authenticated user's masked BYOK settings and embedding status."""
    return get_user_ai_config_status(db, current_user.id)


@router.put(
    "",
    response_model=UserAIConfigResponse,
    dependencies=[
        Depends(
            rate_limit_user(
                "byok_save",
                max_requests_attr="RATE_LIMIT_BYOK_ADMIN_MAX",
                window_seconds_attr="RATE_LIMIT_BYOK_ADMIN_WINDOW_SECONDS",
            )
        )
    ],
)
def upsert_ai_settings(
    payload: UserAIConfigUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Save or update the authenticated user's encrypted Azure OpenAI configuration."""
    try:
        return save_user_ai_config(
            db,
            user_id=current_user.id,
            payload=payload,
        )
    except EncryptionConfigError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="BYOK encryption is not configured on this server.",
        ) from exc
    except (EndpointValidationError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc


@router.patch(
    "/mode",
    response_model=UserAIConfigResponse,
)
def switch_ai_mode(
    payload: UserAIConfigModeRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Switch between Tavya's default AI configuration and the user's saved BYOK configuration."""
    try:
        return update_user_ai_mode(
            db,
            user_id=current_user.id,
            use_custom_openai=payload.use_custom_openai,
            mode=payload.mode,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc


@router.post(
    "/test",
    response_model=UserAIConfigTestResponse,
    dependencies=[
        Depends(
            rate_limit_user(
                "byok_test",
                max_requests_attr="RATE_LIMIT_BYOK_ADMIN_MAX",
                window_seconds_attr="RATE_LIMIT_BYOK_ADMIN_WINDOW_SECONDS",
            )
        )
    ],
)
def test_ai_settings_connection(
    payload: UserAIConfigTestRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Test custom Azure OpenAI credentials (Responses API structured output + 3,072-dim embedding)."""
    try:
        return test_user_ai_connection(
            db,
            user_id=current_user.id,
            payload=payload,
        )
    except EncryptionConfigError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="BYOK encryption is not configured on this server.",
        ) from exc
    except (CredentialDecryptionError, UserAIConfigError) as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc
    except (EndpointValidationError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc


@router.delete(
    "",
    response_model=UserAIConfigResponse,
)
def remove_ai_settings(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Delete the user's saved BYOK configuration and revert to Tavya default."""
    return delete_user_ai_config(db, user_id=current_user.id)


@router.post(
    "/reindex",
    response_model=KnowledgeReindexJobResponse,
    status_code=status.HTTP_202_ACCEPTED,
    dependencies=[
        Depends(
            rate_limit_user(
                "byok_reindex",
                max_requests_attr="RATE_LIMIT_BYOK_ADMIN_MAX",
                window_seconds_attr="RATE_LIMIT_BYOK_ADMIN_WINDOW_SECONDS",
            )
        )
    ],
)
def reindex_my_knowledge(
    payload: UserKnowledgeReindexRequest | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Queue an asynchronous knowledge re-index job for the current user's notes
    and completed transcripts under their active Azure OpenAI embedding profile
    (never falls back to Tavya default on BYOK failure).
    """
    force = payload.force if payload is not None else False
    try:
        return enqueue_user_reindex_job(
            db,
            user_id=current_user.id,
            force=force,
        )
    except AIWorkspaceLockedError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=str(exc),
        ) from exc
    except UserAIConfigError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc
    except EncryptionConfigError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except CredentialDecryptionError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc
    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="AI embedding service is not configured.",
        ) from exc


@router.get(
    "/reindex/status",
    response_model=KnowledgeReindexJobResponse | None,
)
def get_my_reindex_status(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return the latest background knowledge re-index job for the current user."""
    return get_latest_reindex_job(db, user_id=current_user.id)
