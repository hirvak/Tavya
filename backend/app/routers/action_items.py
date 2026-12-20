
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from app.models.action_item import ActionItem
from app.models.note import Note
from app.models.recording import Recording
from app.schemas.action_items import ActionItemStatusUpdate
from app.schemas.action_items import (
    ActionItemCreate,
    ActionItemRead,
)
from app.core.rate_limit import rate_limit_user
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
from app.services.azure_openai_service import use_openai_config


router = APIRouter(
    prefix="/action-items",
    tags=["Action Items"],
)


def handle_ai_provider_error(
    exc: Exception,
    *,
    is_custom: bool | None = None,
) -> HTTPException:
    """Convert custom AI provider exceptions into HTTP errors."""
    custom_mode = (
        (getattr(exc, "source", None) == "custom")
        if is_custom is None
        else is_custom
    )

    if isinstance(exc, AIWorkspaceLockedError):
        return HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=str(exc),
        )

    if isinstance(exc, UserAIConfigError):
        return HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        )

    if isinstance(exc, AIProviderTimeoutError):
        return HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail=(
                str(exc)
                if custom_mode
                else "AI service request timed out."
            ),
        )

    if isinstance(exc, AIProviderUnavailableError):
        return HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                str(exc)
                if custom_mode
                else "AI service is temporarily unavailable."
            ),
        )

    if isinstance(exc, AIProviderResponseError):
        return HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=(
                str(exc)
                if custom_mode
                else "AI service returned an invalid response."
            ),
        )

    return HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="Action-item extraction service is unavailable.",
    )


@router.post(
    "/extract",
    response_model=ActionItemResponse,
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
def extract_action_items_endpoint(
    request: ActionItemRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    custom_config = None
    try:
        custom_config = resolve_custom_openai_config_if_enabled(
            db,
            current_user.id,
        )
        with use_openai_config(custom_config):
            items = extract_action_items(request.text)

        return ActionItemResponse(
            action_items=items,
            total=len(items),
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
        handle_runtime_byok_failure(db, current_user.id, exc)
        raise handle_ai_provider_error(
            exc,
            is_custom=custom_config is not None,
        ) from exc

    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Action-item extraction service is unavailable.",
        ) from exc


@router.post(
    "/extract/note/{note_id}",
    response_model=SavedContentActionItemResponse,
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
        handle_runtime_byok_failure(db, current_user.id, exc)
        raise handle_ai_provider_error(exc) from exc

    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Action-item extraction service is unavailable.",
        ) from exc


@router.post(
    "/extract/recording/{recording_id}",
    response_model=SavedContentActionItemResponse,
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
        handle_runtime_byok_failure(db, current_user.id, exc)
        raise handle_ai_provider_error(exc) from exc

    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Action-item extraction service is unavailable.",
        ) from exc

@router.post(
    "/save",
    response_model=ActionItemRead,
    status_code=status.HTTP_201_CREATED,
)
def save_action_item(
    request: ActionItemCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    # Exactly one source must be provided.
    if (request.note_id is None) == (request.recording_id is None):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Provide either note_id or recording_id, not both.",
        )

    # Validate note ownership.
    if request.note_id is not None:
        note = db.query(Note).filter(
            Note.id == request.note_id,
            Note.user_id == current_user.id,
        ).first()

        if not note:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Note not found.",
            )

        if request.start_sec is not None or request.end_sec is not None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Timestamps can only be provided for recording action items.",
            )

    # Validate recording ownership.
    if request.recording_id is not None:
        recording = db.query(Recording).filter(
            Recording.id == request.recording_id,
            Recording.user_id == current_user.id,
        ).first()

        if not recording:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Recording not found.",
            )

        if (
            request.start_sec is not None
            and request.end_sec is not None
            and request.start_sec > request.end_sec
        ):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="start_sec cannot be greater than end_sec.",
            )

    action_item = ActionItem(
        user_id=current_user.id,
        task=request.task,
        assignee=request.assignee,
        deadline=request.deadline,
        priority=request.priority,
        source_quote=request.source_quote,
        note_id=request.note_id,
        recording_id=request.recording_id,
        start_sec=request.start_sec,
        end_sec=request.end_sec,
    )

    try:
        db.add(action_item)
        db.commit()
        db.refresh(action_item)
    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Could not save action item.",
        )

    return action_item

@router.get(
    "",
    response_model=list[ActionItemRead],
)
def get_action_items(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    action_items = (
        db.query(ActionItem)
        .filter(ActionItem.user_id == current_user.id)
        .order_by(ActionItem.created_at.desc())
        .all()
    )

    return action_items

@router.patch(
    "/{action_item_id}",
    response_model=ActionItemRead,
)
def update_action_item_status(
    action_item_id: int,
    request: ActionItemStatusUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    action_item = (
        db.query(ActionItem)
        .filter(
            ActionItem.id == action_item_id,
            ActionItem.user_id == current_user.id,
        )
        .first()
    )

    if not action_item:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Action item not found.",
        )

    action_item.status = request.status

    try:
        db.commit()
        db.refresh(action_item)
    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Could not update action item.",
        )

    return action_item

@router.delete(
    "/{action_item_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_action_item(
    action_item_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    action_item = (
        db.query(ActionItem)
        .filter(
            ActionItem.id == action_item_id,
            ActionItem.user_id == current_user.id,
        )
        .first()
    )

    if not action_item:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Action item not found.",
        )

    try:
        db.delete(action_item)
        db.commit()
    except Exception:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Could not delete action item.",
        )

    return None