import logging
import re

from pathlib import Path
from fastapi.responses import PlainTextResponse

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session, selectinload

from app.core.constants import MAX_RETRIES
from app.db import get_db
from app.dependencies import get_current_user

from app.models.user import User
from app.models.recording import Recording
from app.models.transcription import Transcription
from app.models.note import Note
from app.models.transcript_segment import TranscriptSegment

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

from app.services.ai_errors import (
    AIProviderResponseError,
    AIProviderUnavailableError,
    AIProviderTimeoutError,
)

from app.schemas.ai_notes import (
    AINoteRequest,
    AINoteResponse,
)

from app.services.ai_notes_service import generate_ai_notes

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
    transcription.completed_at = None
    transcription.processing_started_at = None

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

    new_note = Note(
        user_id=current_user.id,
        recording_id=recording.id,
        title=title,
        content=content,
    )

    db.add(new_note)
    db.commit()
    db.refresh(new_note)

    try:
        from app.services.knowledge_service import index_note

        index_note(db, new_note.id, current_user.id)
        logger.info("Successfully indexed note %s", new_note.id)

    except Exception:
        db.rollback()
        logger.exception(
            "Knowledge indexing failed for note %s",
            new_note.id,
        )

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

    # Save the transcript changes first.
    try:
        db.commit()
        db.refresh(segment)

    except Exception:
        db.rollback()
        raise

    # Reindex after the successful database commit.
    # Indexing failure must not undo the transcript edit.
    try:
        from app.services.knowledge_service import index_transcript

        index_transcript(db, recording_id, current_user.id)

        logger.info(
            "Successfully reindexed transcript for recording %s",
            recording_id,
        )

    except Exception:
        db.rollback()
        logger.exception(
            "Transcript indexing failed for recording %s",
            recording_id,
        )

    return segment


# --------------------------------------------------
# 6. EXPORT TRANSCRIPTION AS TXT
# --------------------------------------------------

@router.get(
    "/{recording_id}/transcription/export",
    response_class=PlainTextResponse,
)
def export_transcription(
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
            detail="Only completed transcriptions can be exported.",
        )

    if not transcription.full_text or not transcription.full_text.strip():
        raise HTTPException(
            status_code=409,
            detail="Transcript contains no text to export.",
        )

    safe_title = re.sub(
        r"[^A-Za-z0-9._-]+",
        "_",
        recording.title,
    ).strip("._")

    if not safe_title:
        safe_title = f"recording_{recording_id}"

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


# --------------------------------------------------
# 7. GENERATE AI SUMMARY
# --------------------------------------------------

@router.post(
    "/{recording_id}/transcription/summary",
    response_model=AISummaryResponse,
    status_code=status.HTTP_200_OK,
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

    try:
        return generate_summary(
            transcript=transcript,
            language=request.language,
        )

    except AIProviderTimeoutError as exc:
        raise HTTPException(
            status_code=504,
            detail="AI service request timed out.",
        ) from exc

    except AIProviderUnavailableError as exc:
        raise HTTPException(
            status_code=503,
            detail="AI service is temporarily unavailable.",
        ) from exc

    except AIProviderResponseError as exc:
        raise HTTPException(
            status_code=502,
            detail="Unable to generate the AI response.",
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

    try:
        return generate_ai_notes(
            transcript=transcript,
            request=request,
        )

    except AIProviderTimeoutError as exc:
        raise HTTPException(
            status_code=504,
            detail="AI service request timed out.",
        ) from exc

    except AIProviderUnavailableError as exc:
        raise HTTPException(
            status_code=503,
            detail="AI service is temporarily unavailable.",
        ) from exc

    except AIProviderResponseError as exc:
        raise HTTPException(
            status_code=502,
            detail="Unable to generate the AI response.",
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
