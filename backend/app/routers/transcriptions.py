import re

from fastapi.responses import PlainTextResponse
from pathlib import Path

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
    # Verify recording ownership.
    recording = db.query(Recording).filter(
        Recording.id == recording_id,
        Recording.user_id == current_user.id,
    ).first()

    if not recording:
        raise HTTPException(
            status_code=404,
            detail="Recording not found.",
        )

    # Check that the original audio file exists.
    audio_path = Path(recording.file_path)

    if not audio_path.is_file():
        raise HTTPException(
            status_code=404,
            detail="Audio file not found.",
        )

    # Check whether a transcription already exists.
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

    # Create a pending transcription job.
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
    # Verify recording ownership.
    recording = db.query(Recording).filter(
        Recording.id == recording_id,
        Recording.user_id == current_user.id,
    ).first()

    if not recording:
        raise HTTPException(
            status_code=404,
            detail="Recording not found.",
        )

    # Fetch transcription and its segments.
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
    # Verify recording ownership.
    recording = db.query(Recording).filter(
        Recording.id == recording_id,
        Recording.user_id == current_user.id,
    ).first()

    if not recording:
        raise HTTPException(
            status_code=404,
            detail="Recording not found.",
        )

    # Lock the transcription row.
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

    # Only failed jobs can be retried.
    if transcription.status != "failed":
        raise HTTPException(
            status_code=409,
            detail=(
                "Only failed transcriptions can be retried. "
                f"Current status: {transcription.status}"
            ),
        )

    # Enforce retry limit.
    if transcription.retry_count >= MAX_RETRIES:
        raise HTTPException(
            status_code=409,
            detail="Maximum retry limit reached.",
        )

    # Verify original audio exists.
    audio_path = Path(recording.file_path)

    if not audio_path.is_file():
        raise HTTPException(
            status_code=404,
            detail="Original audio file not found.",
        )

    # Remove previous transcript segments.
    transcription.segments.clear()

    # Reset transcription for another attempt.
    transcription.retry_count += 1
    transcription.status = "pending"
    transcription.error_message = None
    transcription.full_text = None
    transcription.completed_at = None
    transcription.processing_started_at = None

    db.commit()

    # Fetch updated transcription.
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
    # Verify recording ownership.
    recording = db.query(Recording).filter(
        Recording.id == recording_id,
        Recording.user_id == current_user.id,
    ).first()

    if not recording:
        raise HTTPException(
            status_code=404,
            detail="Recording not found.",
        )

    # Fetch transcription and segments.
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

    # Only completed transcriptions can become notes.
    if transcription.status != "completed":
        raise HTTPException(
            status_code=409,
            detail="Only completed transcriptions can be saved as notes.",
        )

    # Generate content based on selected mode.
    if request.mode == "full":
        content = transcription.full_text or ""

    else:
        selected_ids = set(request.segment_ids or [])

        selected_segments = [
            segment
            for segment in transcription.segments
            if segment.id in selected_ids
        ]

        # Verify every selected segment belongs to this transcription.
        if len(selected_segments) != len(selected_ids):
            raise HTTPException(
                status_code=400,
                detail=(
                    "One or more selected segments do not belong "
                    "to this recording's transcription."
                ),
            )

        # Preserve chronological order.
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

    # Reject empty transcript content.
    if not content.strip():
        raise HTTPException(
            status_code=409,
            detail="The selected transcript contains no text.",
        )

    # Generate default title if needed.
    title = request.title or f"Notes from {recording.title}"

    # Create an editable note linked to the recording.
    new_note = Note(
        user_id=current_user.id,
        recording_id=recording.id,
        title=title,
        content=content,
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
    # Verify recording ownership.
    recording = db.query(Recording).filter(
        Recording.id == recording_id,
        Recording.user_id == current_user.id,
    ).first()

    if not recording:
        raise HTTPException(
            status_code=404,
            detail="Recording not found.",
        )

    # Fetch transcription and its segments.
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

    # Only completed transcriptions can be edited.
    if transcription.status != "completed":
        raise HTTPException(
            status_code=409,
            detail="Only completed transcriptions can be edited.",
        )

    # Find segment within this transcription.
    segment = db.query(TranscriptSegment).filter(
        TranscriptSegment.id == segment_id,
        TranscriptSegment.transcription_id == transcription.id,
    ).first()

    if not segment:
        raise HTTPException(
            status_code=404,
            detail="Transcript segment not found.",
        )

    # Update only the segment text.
    # Original timestamps remain unchanged.
    segment.text = request.text

    # Rebuild full transcript using updated segments.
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

    # Save changes.
    try:
        db.commit()
        db.refresh(segment)

    except Exception:
        db.rollback()
        raise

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
    # 1. Verify recording ownership.
    recording = db.query(Recording).filter(
        Recording.id == recording_id,
        Recording.user_id == current_user.id,
    ).first()

    if not recording:
        raise HTTPException(
            status_code=404,
            detail="Recording not found.",
        )

    # 2. Fetch transcription.
    transcription = db.query(Transcription).filter(
        Transcription.recording_id == recording_id
    ).first()

    if not transcription:
        raise HTTPException(
            status_code=404,
            detail="Transcription not found.",
        )

    # 3. Only completed transcriptions can be exported.
    if transcription.status != "completed":
        raise HTTPException(
            status_code=409,
            detail="Only completed transcriptions can be exported.",
        )

    # 4. Check transcript content.
    if not transcription.full_text or not transcription.full_text.strip():
        raise HTTPException(
            status_code=409,
            detail="Transcript contains no text to export.",
        )

    # 5. Generate a safe filename.
    safe_title = re.sub(
        r"[^A-Za-z0-9._-]+",
        "_",
        recording.title,
    ).strip("._")

    if not safe_title:
        safe_title = f"recording_{recording_id}"

    filename = f"{safe_title}_transcript.txt"

    # 6. Return downloadable UTF-8 text file.
    return PlainTextResponse(
        content=transcription.full_text,
        media_type="text/plain",
        headers={
            "Content-Disposition": (
                f'attachment; filename="{filename}"'
            )
        },
    )
