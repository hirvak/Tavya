
from datetime import datetime, timezone
import logging
import re

from pathlib import Path
from typing import Literal
from fastapi.responses import PlainTextResponse

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session, selectinload

from app.core.constants import MAX_RETRIES
from app.core.rate_limit import rate_limit_user
from app.db import get_db
from app.dependencies import get_current_user

from app.models.user import User
from app.models.recording import Recording
from app.models.transcription import Transcription
from app.models.note import Note
from app.models.transcript_segment import TranscriptSegment
from app.models.transcript_segment_translation import TranscriptSegmentTranslation

from app.schemas.note import NoteResponse, TranscriptNoteCreate

from app.schemas.transcription import (
    TranscriptionCreate,
    TranscriptionResponse,
    TranscriptSegmentResponse,
    TranscriptSegmentUpdate,
)

from app.schemas.ai_summary import (
    AISummaryRequest,
    AISummaryResponse,
)

from app.services.ai_summary_service import generate_summary

from app.services.ai_config_service import (
    handle_runtime_byok_failure,
    resolve_custom_openai_config_if_enabled,
    should_queue_background_indexing,
)
from app.services.ai_errors import (
    AIProviderResponseError,
    AIProviderUnavailableError,
    AIProviderTimeoutError,
    AIWorkspaceLockedError,
    UserAIConfigError,
    sanitize_indexing_error,
)
from app.services.azure_openai_service import use_openai_config

from app.schemas.ai_notes import (
    AINoteRequest,
    AINoteResponse,
)

from app.services.ai_notes_service import generate_ai_notes

from app.services.subtitle_service import (
    generate_srt,
    generate_vtt,
)
from app.schemas.translation import (
    SegmentTranslationRequest,
    TranscriptionTranslationResponse,
)
from app.services.azure_translation_service import SUPPORTED_TRANSLATION_LANGUAGES
from app.services.segment_translation_service import (
    EmptyTranscriptSegmentsError,
    IncompleteTranslationsError,
    TranslationsNotFoundError,
    build_translated_export,
    get_transcription_translations,
    translate_transcription_segments,
)

logger = logging.getLogger(__name__)
router = APIRouter(
    prefix="/recordings",
    tags=["Transcriptions"],
)


# --------------------------------------------------
# 1. CREATE TRANSCRIPTION
# --------------------------------------------------

@router.post(
    "/{recording_id}/transcribe",
    response_model=TranscriptionResponse,
    status_code=status.HTTP_202_ACCEPTED,
    dependencies=[
        Depends(
            rate_limit_user(
                "transcribe_create",
                max_requests_attr="RATE_LIMIT_BYOK_ADMIN_MAX",
                window_seconds_attr="RATE_LIMIT_BYOK_ADMIN_WINDOW_SECONDS",
            )
        )
    ],
)
def create_transcription(
    recording_id: int,
    request: TranscriptionCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    recording = db.query(Recording).filter(
        Recording.id == recording_id,
        Recording.user_id == current_user.id,
    ).first()

    if not recording:
        raise HTTPException(
            status_code=404,
            detail="Recording not found.",
        )

    audio_path = Path(recording.file_path)

    if not audio_path.is_file():
        raise HTTPException(
            status_code=404,
            detail="Audio file not found.",
        )

    existing = db.query(Transcription).filter(
        Transcription.recording_id == recording_id
    ).first()

    if existing:
        raise HTTPException(
            status_code=409,
            detail=(
                "A transcription already exists for this recording. "
                "Use the retry endpoint if it failed."
            ),
        )

    transcription = Transcription(
        recording_id=recording_id,
        requested_language=request.language,
        enable_diarization=request.enable_diarization,
        status="pending",
    )

    db.add(transcription)
    db.commit()
    db.refresh(transcription)

    return transcription


# --------------------------------------------------
# 2. GET TRANSCRIPTION
# --------------------------------------------------

@router.get(
    "/{recording_id}/transcription",
    response_model=TranscriptionResponse,
)
def get_transcription(
    recording_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    recording = db.query(Recording).filter(
        Recording.id == recording_id,
        Recording.user_id == current_user.id,
    ).first()

    if not recording:
        raise HTTPException(
            status_code=404,
            detail="Recording not found.",
        )

    transcription = db.query(Transcription).options(
        selectinload(Transcription.segments)
    ).filter(
        Transcription.recording_id == recording_id
    ).first()

    if not transcription:
        raise HTTPException(
            status_code=404,
            detail="Transcription not found.",
        )

    return transcription


# --------------------------------------------------
# 3. RETRY FAILED TRANSCRIPTION
# --------------------------------------------------

@router.post(
    "/{recording_id}/transcription/retry",
    response_model=TranscriptionResponse,
    status_code=status.HTTP_202_ACCEPTED,
    dependencies=[
        Depends(
            rate_limit_user(
                "transcribe_create",
                max_requests_attr="RATE_LIMIT_BYOK_ADMIN_MAX",
                window_seconds_attr="RATE_LIMIT_BYOK_ADMIN_WINDOW_SECONDS",
            )
        )
    ],
)
def retry_transcription(
    recording_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    recording = db.query(Recording).filter(
        Recording.id == recording_id,
        Recording.user_id == current_user.id,
    ).first()

    if not recording:
        raise HTTPException(
            status_code=404,
            detail="Recording not found.",
        )

    transcription = (
        db.query(Transcription)
        .filter(Transcription.recording_id == recording_id)
        .with_for_update()
        .first()
    )

    if not transcription:
        raise HTTPException(
            status_code=404,
            detail="Transcription not found.",
        )

    if transcription.status != "failed":
        raise HTTPException(
            status_code=409,
            detail=(
                "Only failed transcriptions can be retried. "
                f"Current status: {transcription.status}"
            ),
        )

    if transcription.retry_count >= MAX_RETRIES:
        raise HTTPException(
            status_code=409,
            detail="Maximum retry limit reached.",
        )

    audio_path = Path(recording.file_path)

    if not audio_path.is_file():
        raise HTTPException(
            status_code=404,
            detail="Original audio file not found.",
        )

    transcription.segments.clear()

    transcription.retry_count += 1
    transcription.status = "pending"
    transcription.error_message = None
    transcription.full_text = None
    transcription.language = None
    transcription.completed_at = None
    transcription.processing_started_at = None
    transcription.total_chunks = 0
    transcription.completed_chunks = 0
    transcription.last_completed_chunk = None
    transcription.heartbeat_at = None
    transcription.indexing_status = None
    transcription.indexing_error = None
    transcription.indexing_attempts = 0
    transcription.indexing_started_at = None
    transcription.indexed_at = None

    db.commit()

    updated = db.query(Transcription).options(
        selectinload(Transcription.segments)
    ).filter(
        Transcription.id == transcription.id
    ).first()

    return updated


# --------------------------------------------------
# 4. CREATE NOTE FROM TRANSCRIPT
# --------------------------------------------------

@router.post(
    "/{recording_id}/notes",
    response_model=NoteResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["Notes"],
)
def create_note_from_transcript(
    recording_id: int,
    request: TranscriptNoteCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    recording = db.query(Recording).filter(
        Recording.id == recording_id,
        Recording.user_id == current_user.id,
    ).first()

    if not recording:
        raise HTTPException(
            status_code=404,
            detail="Recording not found.",
        )

    transcription = db.query(Transcription).options(
        selectinload(Transcription.segments)
    ).filter(
        Transcription.recording_id == recording_id
    ).first()

    if not transcription:
        raise HTTPException(
            status_code=404,
            detail="Transcription not found.",
        )

    if transcription.status != "completed":
        raise HTTPException(
            status_code=409,
            detail="Only completed transcriptions can be saved as notes.",
        )

    if request.mode == "full":
        content = transcription.full_text or ""

    else:
        selected_ids = set(request.segment_ids or [])

        selected_segments = [
            segment
            for segment in transcription.segments
            if segment.id in selected_ids
        ]

        if len(selected_segments) != len(selected_ids):
            raise HTTPException(
                status_code=400,
                detail=(
                    "One or more selected segments do not belong "
                    "to this recording's transcription."
                ),
            )

        selected_segments.sort(
            key=lambda segment: (
                segment.start_sec,
                segment.id,
            )
        )

        content = "\n\n".join(
            segment.text.strip()
            for segment in selected_segments
            if segment.text.strip()
        )

    if not content.strip():
        raise HTTPException(
            status_code=409,
            detail="The selected transcript contains no text.",
        )

    title = request.title or f"Notes from {recording.title}"
    queue_indexing = should_queue_background_indexing(db, current_user.id)

    new_note = Note(
        user_id=current_user.id,
        recording_id=recording.id,
        title=title,
        content=content,
        indexing_status="pending" if queue_indexing else None,
        indexing_error=None,
        indexing_attempts=0,
        indexing_started_at=None,
    )

    db.add(new_note)
    db.commit()
    db.refresh(new_note)

    return new_note


# --------------------------------------------------
# 5. EDIT TRANSCRIPT SEGMENT
# --------------------------------------------------

@router.patch(
    "/{recording_id}/transcription/segments/{segment_id}",
    response_model=TranscriptSegmentResponse,
)
def update_transcript_segment(
    recording_id: int,
    segment_id: int,
    request: TranscriptSegmentUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    recording = db.query(Recording).filter(
        Recording.id == recording_id,
        Recording.user_id == current_user.id,
    ).first()

    if not recording:
        raise HTTPException(
            status_code=404,
            detail="Recording not found.",
        )

    transcription = db.query(Transcription).options(
        selectinload(Transcription.segments)
    ).filter(
        Transcription.recording_id == recording_id
    ).first()

    if not transcription:
        raise HTTPException(
            status_code=404,
            detail="Transcription not found.",
        )

    if transcription.status != "completed":
        raise HTTPException(
            status_code=409,
            detail="Only completed transcriptions can be edited.",
        )

    segment = db.query(TranscriptSegment).filter(
        TranscriptSegment.id == segment_id,
        TranscriptSegment.transcription_id == transcription.id,
    ).first()

    if not segment:
        raise HTTPException(
            status_code=404,
            detail="Transcript segment not found.",
        )

    segment.text = request.text

    # Invalidate cached segment translations so stale text is never served.
    db.query(TranscriptSegmentTranslation).filter(
        TranscriptSegmentTranslation.segment_id == segment.id
    ).delete(synchronize_session=False)

    ordered_segments = sorted(
        transcription.segments,
        key=lambda item: (
            item.start_sec,
            item.id,
        ),
    )

    transcription.full_text = " ".join(
        item.text.strip()
        for item in ordered_segments
        if item.text.strip()
    )

    queue_indexing = should_queue_background_indexing(db, current_user.id)
    transcription.indexing_status = "pending" if queue_indexing else None
    transcription.indexing_error = None
    transcription.indexing_attempts = 0
    transcription.indexing_started_at = None

    # Save the transcript changes and queue background indexing atomically.
    try:
        db.commit()
        db.refresh(segment)

    except Exception:
        db.rollback()
        raise

    return segment


# --------------------------------------------------
# 6. EXPORT TRANSCRIPTION AS TXT / SRT / VTT
# --------------------------------------------------

def _get_completed_recording_transcription(
    db: Session,
    recording_id: int,
    user_id: int,
    incomplete_detail: str,
) -> tuple[Recording, Transcription]:
    """Verify recording ownership and return its completed transcription."""
    recording = db.query(Recording).filter(
        Recording.id == recording_id,
        Recording.user_id == user_id,
    ).first()

    if not recording:
        raise HTTPException(
            status_code=404,
            detail="Recording not found.",
        )

    transcription = db.query(Transcription).filter(
        Transcription.recording_id == recording_id
    ).first()

    if not transcription:
        raise HTTPException(
            status_code=404,
            detail="Transcription not found.",
        )

    if transcription.status != "completed":
        raise HTTPException(
            status_code=409,
            detail=incomplete_detail,
        )

    return recording, transcription


@router.get(
    "/{recording_id}/transcription/export",
    response_class=PlainTextResponse,
)
def export_transcription(
    recording_id: int,
    format: str = Query(default="txt"),
    target_language: str | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if format not in {"txt", "srt", "vtt"}:
        raise HTTPException(
            status_code=422,
            detail="Invalid export format. Choose txt, srt, or vtt.",
        )

    if (
        target_language is not None
        and target_language not in SUPPORTED_TRANSLATION_LANGUAGES
    ):
        raise HTTPException(
            status_code=422,
            detail=f"Unsupported target language: {target_language}",
        )

    recording, transcription = _get_completed_recording_transcription(
        db=db,
        recording_id=recording_id,
        user_id=current_user.id,
        incomplete_detail="Only completed transcriptions can be exported.",
    )

    safe_title = re.sub(
        r"[^A-Za-z0-9._-]+",
        "_",
        recording.title,
    ).strip("._")

    if not safe_title:
        safe_title = f"recording_{recording_id}"

    if target_language is not None:
        try:
            content = build_translated_export(
                db=db,
                transcription=transcription,
                target_language=target_language,
                export_format=format,
            )
        except EmptyTranscriptSegmentsError as exc:
            raise HTTPException(
                status_code=409,
                detail=str(exc),
            ) from exc
        except TranslationsNotFoundError as exc:
            raise HTTPException(
                status_code=404,
                detail=str(exc),
            ) from exc
        except IncompleteTranslationsError as exc:
            raise HTTPException(
                status_code=409,
                detail=str(exc),
            ) from exc

        media_types = {
            "txt": "text/plain",
            "srt": "application/x-subrip",
            "vtt": "text/vtt",
        }
        filename = f"{safe_title}_transcript_{target_language}.{format}"
        return PlainTextResponse(
            content=content,
            media_type=media_types[format],
            headers={
                "Content-Disposition": f'attachment; filename="{filename}"'
            },
        )

    if not transcription.full_text or not transcription.full_text.strip():
        raise HTTPException(
            status_code=409,
            detail="Transcript contains no text to export.",
        )

    # TXT export: preserve the existing behavior.
    if format == "txt":
        filename = f"{safe_title}_transcript.txt"

        return PlainTextResponse(
            content=transcription.full_text,
            media_type="text/plain",
            headers={
                "Content-Disposition": (
                    f'attachment; filename="{filename}"'
                )
            },
        )

    # SRT and VTT require timestamped transcript segments.
    segments = db.query(TranscriptSegment).filter(
        TranscriptSegment.transcription_id == transcription.id
    ).order_by(
        TranscriptSegment.start_sec,
        TranscriptSegment.id,
    ).all()

    if not segments:
        raise HTTPException(
            status_code=409,
            detail="No transcript segments are available for subtitle export.",
        )

    if format == "srt":
        content = generate_srt(segments)
        filename = f"{safe_title}_transcript.srt"
        media_type = "application/x-subrip"

    else:
        content = generate_vtt(segments)
        filename = f"{safe_title}_transcript.vtt"
        media_type = "text/vtt"

    return PlainTextResponse(
        content=content,
        media_type=media_type,
        headers={
            "Content-Disposition": (
                f'attachment; filename="{filename}"'
            )
        },
    )


# --------------------------------------------------
# 7. GENERATE AI SUMMARY
# --------------------------------------------------

@router.post(
    "/{recording_id}/transcription/summary",
    response_model=AISummaryResponse,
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
def create_ai_summary(
    recording_id: int,
    request: AISummaryRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    recording = db.query(Recording).filter(
        Recording.id == recording_id,
        Recording.user_id == current_user.id,
    ).first()

    if not recording:
        raise HTTPException(
            status_code=404,
            detail="Recording not found.",
        )

    transcription = db.query(Transcription).filter(
        Transcription.recording_id == recording_id
    ).first()

    if not transcription:
        raise HTTPException(
            status_code=404,
            detail="Transcription not found.",
        )

    if transcription.status != "completed":
        raise HTTPException(
            status_code=409,
            detail="Only completed transcriptions can be summarized.",
        )

    transcript = transcription.full_text or ""

    if not transcript.strip():
        raise HTTPException(
            status_code=409,
            detail="Transcript contains no text to summarize.",
        )

    custom_config = None
    try:
        custom_config = resolve_custom_openai_config_if_enabled(
            db,
            current_user.id,
        )
        with use_openai_config(custom_config):
            return generate_summary(
                transcript=transcript,
                language=request.language,
            )

    except AIWorkspaceLockedError as exc:
        raise HTTPException(
            status_code=403,
            detail=str(exc),
        ) from exc

    except UserAIConfigError as exc:
        raise HTTPException(
            status_code=422,
            detail=str(exc),
        ) from exc

    except AIProviderTimeoutError as exc:
        raise HTTPException(
            status_code=504,
            detail=(
                str(exc)
                if custom_config is not None
                else "AI service request timed out."
            ),
        ) from exc

    except AIProviderUnavailableError as exc:
        raise HTTPException(
            status_code=503,
            detail=(
                str(exc)
                if custom_config is not None
                else "AI service is temporarily unavailable."
            ),
        ) from exc

    except AIProviderResponseError as exc:
        handle_runtime_byok_failure(db, current_user.id, exc)
        raise HTTPException(
            status_code=502,
            detail=(
                str(exc)
                if custom_config is not None
                else "Unable to generate the AI response."
            ),
        ) from exc

    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail=str(exc),
        ) from exc

    except RuntimeError as exc:
        raise HTTPException(
            status_code=503,
            detail="AI service is not properly configured.",
        ) from exc


# --------------------------------------------------
# 8. GENERATE AI-POWERED NOTES
# --------------------------------------------------

@router.post(
    "/{recording_id}/transcription/ai-notes",
    response_model=AINoteResponse,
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
def create_ai_notes(
    recording_id: int,
    request: AINoteRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    recording = db.query(Recording).filter(
        Recording.id == recording_id,
        Recording.user_id == current_user.id,
    ).first()

    if not recording:
        raise HTTPException(
            status_code=404,
            detail="Recording not found.",
        )

    transcription = db.query(Transcription).filter(
        Transcription.recording_id == recording_id,
    ).first()

    if not transcription:
        raise HTTPException(
            status_code=404,
            detail="Transcription not found.",
        )

    if transcription.status != "completed":
        raise HTTPException(
            status_code=409,
            detail="Only completed transcriptions can generate AI notes.",
        )

    transcript = (transcription.full_text or "").strip()

    if not transcript:
        raise HTTPException(
            status_code=409,
            detail="Transcription contains no text.",
        )

    custom_config = None
    try:
        custom_config = resolve_custom_openai_config_if_enabled(
            db,
            current_user.id,
        )
        with use_openai_config(custom_config):
            return generate_ai_notes(
                transcript=transcript,
                request=request,
            )

    except AIWorkspaceLockedError as exc:
        raise HTTPException(
            status_code=403,
            detail=str(exc),
        ) from exc

    except UserAIConfigError as exc:
        raise HTTPException(
            status_code=422,
            detail=str(exc),
        ) from exc

    except AIProviderTimeoutError as exc:
        raise HTTPException(
            status_code=504,
            detail=(
                str(exc)
                if custom_config is not None
                else "AI service request timed out."
            ),
        ) from exc

    except AIProviderUnavailableError as exc:
        raise HTTPException(
            status_code=503,
            detail=(
                str(exc)
                if custom_config is not None
                else "AI service is temporarily unavailable."
            ),
        ) from exc

    except AIProviderResponseError as exc:
        handle_runtime_byok_failure(db, current_user.id, exc)
        raise HTTPException(
            status_code=502,
            detail=(
                str(exc)
                if custom_config is not None
                else "Unable to generate the AI response."
            ),
        ) from exc

    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail=str(exc),
        ) from exc

    except RuntimeError as exc:
        raise HTTPException(
            status_code=503,
            detail="AI service is not properly configured.",
        ) from exc


# --------------------------------------------------
# 8B. RETRY / RE-INDEX COMPLETED TRANSCRIPT KNOWLEDGE
# --------------------------------------------------

@router.post(
    "/{recording_id}/transcription/reindex",
    response_model=TranscriptionResponse,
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
def reindex_recording_transcript(
    recording_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Explicitly re-index a completed recording transcript using the owner's active AI config."""
    _, transcription = _get_completed_recording_transcription(
        db=db,
        recording_id=recording_id,
        user_id=current_user.id,
        incomplete_detail="Only completed transcriptions can be re-indexed.",
    )

    from app.services.knowledge_service import index_transcript

    try:
        index_transcript(db, recording_id, current_user.id)
        transcription.indexing_status = "completed"
        transcription.indexing_error = None
        transcription.indexing_attempts = (transcription.indexing_attempts or 0) + 1
        transcription.indexing_started_at = None
        transcription.indexed_at = datetime.now(timezone.utc)
        db.commit()
    except Exception as exc:
        db.rollback()
        failed_tx = (
            db.query(Transcription)
            .filter(Transcription.id == transcription.id)
            .first()
        )
        if failed_tx is not None:
            failed_tx.indexing_status = "failed"
            failed_tx.indexing_error = sanitize_indexing_error(exc)
            failed_tx.indexing_attempts = (failed_tx.indexing_attempts or 0) + 1
            failed_tx.indexing_started_at = None
            db.commit()

        if isinstance(exc, AIWorkspaceLockedError):
            raise HTTPException(status_code=403, detail=str(exc)) from exc
        if isinstance(exc, UserAIConfigError):
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        if isinstance(exc, AIProviderTimeoutError):
            raise HTTPException(status_code=504, detail=str(exc)) from exc
        if isinstance(exc, AIProviderResponseError):
            handle_runtime_byok_failure(db, current_user.id, exc)
            raise HTTPException(status_code=502, detail=str(exc)) from exc
        if isinstance(exc, AIProviderUnavailableError):
            raise HTTPException(status_code=503, detail=str(exc)) from exc
        if isinstance(exc, ValueError):
            raise HTTPException(status_code=422, detail=str(exc)) from exc
        raise HTTPException(
            status_code=503,
            detail="Transcript indexing failed.",
        ) from exc

    updated = (
        db.query(Transcription)
        .options(selectinload(Transcription.segments))
        .filter(Transcription.id == transcription.id)
        .first()
    )
    return updated


# --------------------------------------------------
# 9. SEGMENT-ALIGNED TRANSCRIPTION TRANSLATION
# --------------------------------------------------

@router.post(
    "/{recording_id}/transcription/translate",
    response_model=TranscriptionTranslationResponse,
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
def translate_recording_segments(
    recording_id: int,
    request: SegmentTranslationRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Translate transcript segments individually while preserving timestamps."""
    _, transcription = _get_completed_recording_transcription(
        db=db,
        recording_id=recording_id,
        user_id=current_user.id,
        incomplete_detail="Only completed transcriptions can be translated.",
    )

    try:
        return translate_transcription_segments(
            db=db,
            recording_id=recording_id,
            transcription=transcription,
            target_language=request.target_language,
            source_language=request.source_language,
            force_refresh=request.force_refresh,
        )

    except EmptyTranscriptSegmentsError as exc:
        raise HTTPException(
            status_code=409,
            detail=str(exc),
        ) from exc

    except ValueError as exc:
        raise HTTPException(
            status_code=422,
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


@router.get(
    "/{recording_id}/transcription/translations",
    response_model=TranscriptionTranslationResponse,
    status_code=status.HTTP_200_OK,
)
def get_recording_segment_translations(
    recording_id: int,
    target_language: Literal["en", "hi", "gu"] = Query(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Retrieve stored segment-aligned translations for a recording."""
    _, transcription = _get_completed_recording_transcription(
        db=db,
        recording_id=recording_id,
        user_id=current_user.id,
        incomplete_detail="Only completed transcriptions have translations.",
    )

    try:
        return get_transcription_translations(
            db=db,
            recording_id=recording_id,
            transcription=transcription,
            target_language=target_language,
        )

    except EmptyTranscriptSegmentsError as exc:
        raise HTTPException(
            status_code=409,
            detail=str(exc),
        ) from exc

    except TranslationsNotFoundError as exc:
        raise HTTPException(
            status_code=404,
            detail=str(exc),
        ) from exc

    except ValueError as exc:
        raise HTTPException(
            status_code=422,
            detail=str(exc),
        ) from exc
