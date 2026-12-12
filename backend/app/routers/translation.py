
from fastapi import APIRouter, Depends, HTTPException, status

from app.dependencies import get_current_user
from app.models.user import User
from app.schemas.translation import (
    TranslationRequest,
    TranslationResponse,
)
from app.services.ai_errors import (
    AIProviderResponseError,
    AIProviderTimeoutError,
    AIProviderUnavailableError,
)
from app.services.azure_translation_service import translate_text


router = APIRouter(
    prefix="/translation",
    tags=["Translation"],
)


@router.post(
    "/translate",
    response_model=TranslationResponse,
    status_code=status.HTTP_200_OK,
)
def translate(
    request: TranslationRequest,
    current_user: User = Depends(get_current_user),
):
    """Translate text between English, Hindi and Gujarati."""

    try:
        return translate_text(
            text=request.text,
            source_language=request.source_language,
            target_language=request.target_language,
        )

    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc

    except AIProviderResponseError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="The translation service returned an invalid response.",
        ) from exc

    except AIProviderUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Translation service is currently unavailable.",
        ) from exc

    except AIProviderTimeoutError as exc:
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail="The translation service request timed out.",
        ) from exc
