
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.db import get_db
from app.dependencies import get_current_user
from app.models.user import User
from app.schemas.action_items import (
    ActionItemRequest,
    ActionItemResponse,
    SavedContentActionItemResponse,
)
from app.services.action_item_service import (
    extract_action_items,
    extract_action_items_from_note,
    extract_action_items_from_recording,
)
from app.services.ai_errors import (
    AIProviderResponseError,
    AIProviderUnavailableError,
    AIProviderTimeoutError,
)


router = APIRouter(
    prefix="/action-items",
    tags=["Action Items"],
)


def handle_ai_provider_error(exc: Exception) -> HTTPException:
    """Convert custom AI provider exceptions into HTTP errors."""

    if isinstance(exc, AIProviderTimeoutError):
        return HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail="AI service request timed out.",
        )

    if isinstance(exc, AIProviderUnavailableError):
        return HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="AI service is temporarily unavailable.",
        )

    if isinstance(exc, AIProviderResponseError):
        return HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="AI service returned an invalid response.",
        )

    return HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="Action-item extraction service is unavailable.",
    )


@router.post(
    "/extract",
    response_model=ActionItemResponse,
    status_code=status.HTTP_200_OK,
)
def extract_action_items_endpoint(
    request: ActionItemRequest,
    current_user: User = Depends(get_current_user),
):
    try:
        items = extract_action_items(request.text)

        return ActionItemResponse(
            action_items=items,
            total=len(items),
        )

    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc

    except (
        AIProviderTimeoutError,
        AIProviderUnavailableError,
        AIProviderResponseError,
    ) as exc:
        raise handle_ai_provider_error(exc) from exc

    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Action-item extraction service is unavailable.",
        ) from exc


@router.post(
    "/extract/note/{note_id}",
    response_model=SavedContentActionItemResponse,
)
def extract_from_note(
    note_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        items = extract_action_items_from_note(
            db=db,
            note_id=note_id,
            user_id=current_user.id,
        )

        return SavedContentActionItemResponse(
            action_items=items,
            total=len(items),
        )

    except ValueError as exc:
        message = str(exc)

        error_status = (
            status.HTTP_404_NOT_FOUND
            if message == "Note not found."
            else status.HTTP_422_UNPROCESSABLE_ENTITY
        )

        raise HTTPException(
            status_code=error_status,
            detail=message,
        ) from exc

    except (
        AIProviderTimeoutError,
        AIProviderUnavailableError,
        AIProviderResponseError,
    ) as exc:
        raise handle_ai_provider_error(exc) from exc

    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Action-item extraction service is unavailable.",
        ) from exc


@router.post(
    "/extract/recording/{recording_id}",
    response_model=SavedContentActionItemResponse,
)
def extract_from_recording(
    recording_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        items = extract_action_items_from_recording(
            db=db,
            recording_id=recording_id,
            user_id=current_user.id,
        )

        return SavedContentActionItemResponse(
            action_items=items,
            total=len(items),
        )

    except ValueError as exc:
        message = str(exc)

        error_status = (
            status.HTTP_404_NOT_FOUND
            if message == "Recording not found."
            else status.HTTP_422_UNPROCESSABLE_ENTITY
        )

        raise HTTPException(
            status_code=error_status,
            detail=message,
        ) from exc

    except (
        AIProviderTimeoutError,
        AIProviderUnavailableError,
        AIProviderResponseError,
    ) as exc:
        raise handle_ai_provider_error(exc) from exc

    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Action-item extraction service is unavailable.",
        ) from exc
