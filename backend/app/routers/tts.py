
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.rate_limit import rate_limit_user
from app.db import get_db
from app.dependencies import get_current_user
from app.models.user import User
from app.models.recording import Recording
from app.schemas.tts import (
    TTSSynthesizeRequest,
    TTSSynthesizeResponse,
    TTSVoiceResponse,
)
from app.services.azure_tts_service import (
    get_supported_voices,
    synthesize_text,
)
from app.services.azure_translation_service import translate_text
from app.services.audio_processing import get_audio_metadata
from app.services.storage_service import (
    save_audio_bytes,
    delete_audio_file,
)


router = APIRouter(
    prefix="/tts",
    tags=["Text to Speech"],
)


@router.get(
    "/voices",
    response_model=list[TTSVoiceResponse],
)
def list_tts_voices(
    current_user: User = Depends(get_current_user),
):
    """Return available Azure Neural TTS voices."""
    return get_supported_voices()


@router.post(
    "/synthesize",
    response_model=TTSSynthesizeResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[
        Depends(
            rate_limit_user(
                "tts_synthesize",
                max_requests_attr="RATE_LIMIT_TTS_MAX",
                window_seconds_attr="RATE_LIMIT_TTS_WINDOW_SECONDS",
            )
        )
    ],
)
def synthesize_speech(
    request: TTSSynthesizeRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Translate input into the selected voice's language,
    generate speech, and save it as a recording.
    """

    original_text = request.text.strip()

    if not original_text:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Text cannot be empty.",
        )

    title = (
        request.title.strip()
        if request.title is not None
        else "Text to Speech"
    )

    if not title:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Title cannot be empty.",
        )

    if len(title) > 255:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Title cannot exceed 255 characters.",
        )

    file_path = None

    try:
        # 1. Validate the selected voice and find its target language.
        selected_voice = next(
            (
                voice
                for voice in get_supported_voices()
                if voice["voice_name"] == request.voice_name
            ),
            None,
        )

        if selected_voice is None:
            raise ValueError("Unsupported TTS voice.")

        target_language = selected_voice["locale"].split("-")[0]

        # 2. Translate the original text into the voice's language.
        translation = translate_text(
            text=original_text,
            source_language=request.source_language,
            target_language=target_language,
        )

        translated_text = translation["translated_text"]
        detected_source_language = translation["source_language"]

        # 3. Generate speech from the translated text.
        audio_data = synthesize_text(
            text=translated_text,
            voice_name=request.voice_name,
        )

        # 4. Save generated MP3 in the user's storage directory.
        max_bytes = settings.MAX_AUDIO_SIZE_MB * 1024 * 1024

        file_path = save_audio_bytes(
            audio_data=audio_data,
            user_id=current_user.id,
            extension="mp3",
            max_bytes=max_bytes,
        )

        # 5. Read audio metadata.
        metadata = get_audio_metadata(file_path)
        duration = metadata["duration"]

        if duration <= 0:
            raise ValueError("Generated audio has an invalid duration.")

        if duration > settings.MAX_AUDIO_DURATION_SECONDS:
            raise ValueError(
                "Generated audio exceeds the maximum duration limit."
            )

        # 6. Create the database recording.
        new_recording = Recording(
            user_id=current_user.id,
            title=title,
            file_path=str(file_path),
            duration=duration,
            source="tts",
        )

        db.add(new_recording)
        db.commit()
        db.refresh(new_recording)

        # 7. Return recording details and translation information.
        return {
            "id": new_recording.id,
            "title": new_recording.title,
            "duration": new_recording.duration,
            "source": new_recording.source,
            "created_at": new_recording.created_at,
            "original_text": original_text,
            "translated_text": translated_text,
            "source_language": detected_source_language,
            "target_language": target_language,
            "voice_name": request.voice_name,
        }

    except ValueError as exc:
        db.rollback()

        if file_path:
            delete_audio_file(file_path)

        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc

    except Exception as exc:
        db.rollback()

        if file_path:
            delete_audio_file(file_path)

        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Translation, speech generation or audio processing failed.",
        ) from exc
