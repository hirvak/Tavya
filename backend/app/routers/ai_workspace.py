
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.rate_limit import rate_limit_user
from app.db import get_db
from app.dependencies import get_current_user
from app.models.user import User
from app.schemas.ai_workspace import (
    AIWorkspaceRequest,
    AIWorkspaceResponse,
)
from app.services.ai_config_service import (
    handle_runtime_byok_failure,
    resolve_custom_openai_config_if_enabled,
)
from app.services.ai_errors import (
    AIProviderResponseError,
    AIProviderUnavailableError,
    AIProviderTimeoutError,
    AIWorkspaceLockedError,
    UserAIConfigError,
)
from app.services.ai_workspace_service import run_ai_workspace
from app.services.azure_openai_service import use_openai_config


router = APIRouter(
    prefix="/ai-workspace",
    tags=["AI Workspace"],
)


@router.post(
    "/generate",
    response_model=AIWorkspaceResponse,
    status_code=status.HTTP_200_OK,
    dependencies=[
        Depends(
            rate_limit_user(
                "ai_requests",
                max_requests_attr="RATE_LIMIT_AI_MAX",
                window_seconds_attr="RATE_LIMIT_AI_WINDOW_SECONDS",
            )
        )
    ],
)
def generate_workspace_content(
    request: AIWorkspaceRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Generate content using an AI Workspace tool.

    Authentication is required.
    Generated content is returned but not automatically saved.
    """
    custom_config = None
    try:
        resolved_config = resolve_custom_openai_config_if_enabled(
            db,
            current_user.id,
        )
        if request.tool != "translation":
            custom_config = resolved_config

        with use_openai_config(custom_config):
            return run_ai_workspace(request)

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

    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc

    except AIProviderResponseError as exc:
        handle_runtime_byok_failure(db, current_user.id, exc)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=(
                str(exc)
                if custom_config is not None
                else "The AI service returned an invalid response."
            ),
        ) from exc

    except AIProviderUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                str(exc)
                if custom_config is not None
                else "The AI service is temporarily unavailable."
            ),
        ) from exc

    except AIProviderTimeoutError as exc:
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail=(
                str(exc)
                if custom_config is not None
                else "The AI service request timed out."
            ),
        ) from exc

    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="AI service is currently unavailable.",
        ) from exc
