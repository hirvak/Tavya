
from fastapi import APIRouter, Depends, HTTPException, status

from app.dependencies import get_current_user
from app.models.user import User
from app.schemas.ai_workspace import (
    AIWorkspaceRequest,
    AIWorkspaceResponse,
)
from app.services.ai_errors import (
    AIProviderResponseError,
    AIProviderUnavailableError,
    AIProviderTimeoutError,
)
from app.services.ai_workspace_service import run_ai_workspace


router = APIRouter(
    prefix="/ai-workspace",
    tags=["AI Workspace"],
)


@router.post(
    "/generate",
    response_model=AIWorkspaceResponse,
    status_code=status.HTTP_200_OK,
)
def generate_workspace_content(
    request: AIWorkspaceRequest,
    current_user: User = Depends(get_current_user),
):
    """
    Generate content using an AI Workspace tool.

    Authentication is required.
    Generated content is returned but not automatically saved.
    """

    try:
        return run_ai_workspace(request)

    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc

    except AIProviderResponseError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="The AI service returned an invalid response.",
        ) from exc

    except AIProviderUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The AI service is temporarily unavailable.",
        ) from exc

    except AIProviderTimeoutError as exc:
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail="The AI service request timed out.",
        ) from exc

    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="AI service is currently unavailable.",
        ) from exc
