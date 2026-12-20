
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.rate_limit import rate_limit_user
from app.db import get_db
from app.dependencies import get_current_user
from app.models.user import User

from app.schemas.rag import RAGRequest, RAGResponse

from app.services.ai_config_service import handle_runtime_byok_failure
from app.services.rag_service import generate_rag_answer
from app.services.ai_errors import (
    AIProviderResponseError,
    AIProviderUnavailableError,
    AIProviderTimeoutError,
    AIWorkspaceLockedError,
    UserAIConfigError,
)


router = APIRouter(
    prefix="/ask",
    tags=["Ask My Recordings"],
)


@router.post(
    "",
    response_model=RAGResponse,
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
def ask_my_recordings(
    request: RAGRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Answer questions using the authenticated user's
    saved notes and recordings.
    """

    try:
        result = generate_rag_answer(
            db=db,
            question=request.question,
            user_id=current_user.id,
            limit=request.limit,
        )

        return RAGResponse(
            question=request.question.strip(),
            **result,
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

    except AIProviderResponseError as exc:
        handle_runtime_byok_failure(db, current_user.id, exc)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=str(exc) or "The AI service returned an invalid response.",
        ) from exc

    except AIProviderUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc) or "The AI service is temporarily unavailable.",
        ) from exc

    except AIProviderTimeoutError as exc:
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail=str(exc) or "The AI service request timed out.",
        ) from exc

    except RuntimeError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The AI service is currently unavailable.",
        ) from exc
