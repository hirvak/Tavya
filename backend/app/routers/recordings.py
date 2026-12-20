
import mimetypes
from pathlib import Path
from typing import Literal

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    UploadFile,
    status,
)
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session, joinedload

from app.core.config import settings
from app.core.rate_limit import rate_limit_user
from app.db import get_db
from app.dependencies import get_current_user
from app.models.user import User
from app.models.recording import Recording
from app.schemas.recording import (
    RecordingListItemResponse,
    RecordingResponse,
    RecordingUpdate,
)
from app.services.audio_processing import get_audio_metadata
from app.services.storage_service import save_audio_file, delete_audio_file


router = APIRouter(
    prefix="/recordings",
    tags=["Recordings"]
)


ALLOWED_EXTENSIONS = {".mp3", ".wav", ".m4a", ".webm"}


@router.post(
    "/upload",
    response_model=RecordingResponse,
    status_code=status.HTTP_201_CREATED,
    dependencies=[
        Depends(
            rate_limit_user(
                "recordings_upload",
                max_requests_attr="RATE_LIMIT_UPLOAD_MAX",
                window_seconds_attr="RATE_LIMIT_UPLOAD_WINDOW_SECONDS",
            )
        )
    ],
)
async def upload_recording(
    file: UploadFile = File(...),
    title: str | None = Form(default=None, max_length=255),
    source: Literal["uploaded", "recorded"] = Form(default="uploaded"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # 1. Validate filename and extension
    if not file.filename:
        raise HTTPException(
            status_code=400,
            detail="Filename is required."
        )

    extension = Path(file.filename).suffix.lower()

    if extension not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail="Unsupported audio format. Use MP3, WAV, M4A or WebM."
        )

    # 2. Determine recording title
    if title is not None:
        title = title.strip()

        if not title:
            raise HTTPException(
                status_code=400,
                detail="Title cannot be empty."
            )
    else:
        title = Path(file.filename).stem[:255] or "Untitled recording"

    file_path = None

    try:
        # 3. Save file with size limit
        max_bytes = settings.MAX_AUDIO_SIZE_MB * 1024 * 1024

        file_path = await save_audio_file(
            file=file,
            user_id=current_user.id,
            extension=extension,
            max_bytes=max_bytes
        )

        # 4. Inspect actual audio content
        metadata = get_audio_metadata(file_path)

        # 5. Validate duration
        duration = metadata["duration"]

        if duration <= 0:
            raise ValueError("Audio duration must be greater than zero.")

        if duration > settings.MAX_AUDIO_DURATION_SECONDS:
            raise ValueError("Audio exceeds the maximum duration limit.")

        # 6. Create database record
        new_recording = Recording(
            user_id=current_user.id,
            title=title,
            file_path=str(file_path),
            duration=duration,
            source=source
        )

        db.add(new_recording)
        db.commit()
        db.refresh(new_recording)

        return new_recording

    except ValueError as exc:
        db.rollback()

        if file_path:
            file_path.unlink(missing_ok=True)

        raise HTTPException(
            status_code=400,
            detail=str(exc)
        ) from exc

    except Exception:
        db.rollback()

        if file_path:
            file_path.unlink(missing_ok=True)

        raise HTTPException(
            status_code=500,
            detail="Unable to upload recording."
        )


TRANSCRIPT_PREVIEW_MAX_CHARS = 160


def _build_transcript_preview(full_text: str | None) -> str | None:
    if not isinstance(full_text, str):
        return None
    normalized = " ".join(full_text.split())
    if not normalized:
        return None
    if len(normalized) <= TRANSCRIPT_PREVIEW_MAX_CHARS:
        return normalized
    return f"{normalized[:TRANSCRIPT_PREVIEW_MAX_CHARS - 1].rstrip()}…"


def _serialize_recording_list_item(recording: Recording) -> RecordingListItemResponse:
    transcription = recording.transcription
    transcription_status = transcription.status if transcription else None
    transcription_language = (
        (transcription.language or transcription.requested_language)
        if transcription
        else None
    )
    enable_diarization = (
        transcription.enable_diarization if transcription else None
    )
    transcript_preview = (
        _build_transcript_preview(transcription.full_text)
        if transcription and transcription.status == "completed"
        else None
    )
    return RecordingListItemResponse(
        id=recording.id,
        title=recording.title,
        duration=recording.duration,
        source=recording.source,
        created_at=recording.created_at,
        transcription_status=transcription_status,
        transcription_language=transcription_language,
        enable_diarization=enable_diarization,
        transcript_preview=transcript_preview,
    )


@router.get("/", response_model=list[RecordingListItemResponse])
def get_recordings(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    recordings = (
        db.query(Recording)
        .options(joinedload(Recording.transcription))
        .filter(Recording.user_id == current_user.id)
        .order_by(Recording.created_at.desc())
        .all()
    )
    return [_serialize_recording_list_item(item) for item in recordings]


@router.get("/{recording_id}/audio")
def get_recording_audio(
    recording_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    recording = db.query(Recording).filter(
        Recording.id == recording_id,
        Recording.user_id == current_user.id
    ).first()

    if not recording:
        raise HTTPException(
            status_code=404,
            detail="Recording not found."
        )

    file_path = Path(recording.file_path).resolve()
    storage_root = settings.AUDIO_STORAGE_DIR.resolve()

    if not file_path.is_relative_to(storage_root):
        raise HTTPException(
            status_code=400,
            detail="Invalid recording path."
        )

    if not file_path.is_file():
        raise HTTPException(
            status_code=404,
            detail="Audio file not found."
        )

    media_type, _ = mimetypes.guess_type(file_path.name)

    return FileResponse(
        path=file_path,
        media_type=media_type or "application/octet-stream",
        filename=file_path.name
    )


@router.patch("/{recording_id}", response_model=RecordingResponse)
def rename_recording(
    recording_id: int,
    recording_data: RecordingUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    recording = db.query(Recording).filter(
        Recording.id == recording_id,
        Recording.user_id == current_user.id
    ).first()

    if not recording:
        raise HTTPException(
            status_code=404,
            detail="Recording not found."
        )

    recording.title = recording_data.title.strip()

    if not recording.title:
        raise HTTPException(
            status_code=400,
            detail="Title cannot be empty."
        )

    db.commit()
    db.refresh(recording)

    return recording


@router.delete("/{recording_id}")
def delete_recording(
    recording_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    recording = db.query(Recording).filter(
        Recording.id == recording_id,
        Recording.user_id == current_user.id
    ).first()

    if not recording:
        raise HTTPException(
            status_code=404,
            detail="Recording not found."
        )

    file_path = Path(recording.file_path)

    db.delete(recording)
    db.commit()

    try:
        delete_audio_file(file_path)
    except OSError:
        # The database record is deleted, but the physical
        # file may need cleanup later.
        pass

    return {"message": "Recording deleted successfully."}
