
import hashlib
import logging
import shutil
import signal
import threading
import time

from datetime import datetime, timedelta, timezone
from pathlib import Path
from uuid import uuid4

from sqlalchemy import or_
from sqlalchemy.orm import joinedload, selectinload

from app.core.config import settings
from app.core.constants import MAX_RETRIES
from app.db import SessionLocal
from app.models.recording import Recording
from app.models.transcription import Transcription
from app.models.transcript_segment import TranscriptSegment
from app.core.transcription_languages import (
    CODE_MIXED_LANGUAGE_CANDIDATES,
    normalize_transcription_language,
)
from app.services.audio_chunking_service import split_audio_into_chunks
from app.services.audio_processing import convert_to_wav
from app.services.azure_speech_service import (
    transcribe_audio,
    transcribe_audio_with_diarization,
)


logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(levelname)s - %(message)s",
)

logger = logging.getLogger(__name__)


_SAFE_FFMPEG_VALUE_ERRORS = frozenset({
    "Unable to convert this audio file.",
    "Audio conversion timed out.",
})

_shutdown_requested = threading.Event()


def _handle_shutdown_signal(signum, _frame):
    """Mark shutdown requested on SIGINT/SIGTERM so active jobs pause safely."""
    logger.info("Shutdown signal %s received; stopping worker gracefully.", signum)
    _shutdown_requested.set()


class _MissingSourceAudioError(FileNotFoundError):
    """Internal marker error for missing source audio files."""


# ---------------------------------------------------------------------
# Job claiming
# ---------------------------------------------------------------------

def claim_next_job():
    """Find and claim one pending transcription job."""

    db = SessionLocal()

    try:
        transcription = (
            db.query(Transcription)
            .filter(Transcription.status == "pending")
            .order_by(
                Transcription.created_at.asc(),
                Transcription.id.asc(),
            )
            .with_for_update(skip_locked=True)
            .first()
        )

        if not transcription:
            db.rollback()
            return None

        now = datetime.now(timezone.utc)

        transcription.status = "processing"
        transcription.processing_started_at = now
        transcription.heartbeat_at = now
        transcription.error_message = None

        transcription_id = transcription.id

        db.commit()

        logger.info("Claimed transcription job %s", transcription_id)

        return transcription_id

    except Exception:
        db.rollback()
        logger.exception("Unable to claim transcription job")
        raise

    finally:
        db.close()


# ---------------------------------------------------------------------
# Common helpers
# ---------------------------------------------------------------------

def _as_utc(dt: datetime) -> datetime:
    """Normalize a datetime to UTC for consistent lease comparisons."""

    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)

    return dt.astimezone(timezone.utc)


def _sanitize_worker_error(exc: Exception) -> str:
    """Map worker exceptions to safe user-facing messages."""

    if isinstance(exc, _MissingSourceAudioError):
        return "Original audio file not found."

    if isinstance(exc, TimeoutError):
        return "Transcription timed out. Please try again."

    if isinstance(exc, RuntimeError):
        return "Speech recognition service failed. Please retry."

    if isinstance(exc, ValueError) and str(exc) in _SAFE_FFMPEG_VALUE_ERRORS:
        return str(exc)

    return "Transcription failed due to an internal processing error."


def _validate_source_audio_path(raw_file_path: str) -> Path:
    """Ensure the source audio remains inside AUDIO_STORAGE_DIR."""

    try:
        storage_root = settings.AUDIO_STORAGE_DIR.resolve()
        resolved_path = Path(raw_file_path).resolve()

    except (OSError, RuntimeError, ValueError) as exc:
        raise ValueError("Invalid audio path.") from exc

    if not resolved_path.is_relative_to(storage_root):
        raise ValueError("Audio file path escapes storage directory.")

    if not resolved_path.is_file():
        raise _MissingSourceAudioError("Original audio file not found.")

    return resolved_path


# ---------------------------------------------------------------------
# Heartbeat and lease management
# ---------------------------------------------------------------------

def _update_job_heartbeat(
    transcription_id: int,
    claimed_lease: datetime,
) -> bool:
    """Update heartbeat only if this worker still owns the job."""

    db = SessionLocal()

    try:
        job = (
            db.query(Transcription)
            .filter(
                Transcription.id == transcription_id,
                Transcription.status == "processing",
                Transcription.processing_started_at == claimed_lease,
            )
            .with_for_update()
            .first()
        )

        if job is None:
            db.rollback()
            return False

        job.heartbeat_at = datetime.now(timezone.utc)

        db.commit()
        return True

    except Exception:
        db.rollback()
        logger.exception(
            "Unable to update heartbeat for job %s",
            transcription_id,
        )
        raise

    finally:
        db.close()


class _Heartbeat:
    """Maintain a job heartbeat while external processing is running."""

    def __init__(
        self,
        transcription_id: int,
        claimed_lease: datetime,
    ):
        self.transcription_id = transcription_id
        self.claimed_lease = claimed_lease

        self.stop_event = threading.Event()
        self.lease_lost = threading.Event()

        interval = max(
            1,
            min(
                30,
                settings.WORKER_STALE_JOB_SECONDS // 3,
            ),
        )

        self.interval = interval

        self.thread = threading.Thread(
            target=self._run,
            name=f"transcription-heartbeat-{transcription_id}",
            daemon=True,
        )

    def _run(self):
        while not self.stop_event.wait(self.interval):
            try:
                updated = _update_job_heartbeat(
                    self.transcription_id,
                    self.claimed_lease,
                )

                if not updated:
                    logger.warning(
                        "Worker lost lease for transcription %s",
                        self.transcription_id,
                    )
                    self.lease_lost.set()
                    return

            except Exception:
                logger.exception(
                    "Heartbeat failed for transcription %s",
                    self.transcription_id,
                )

                # Fail safely: an uncertain lease must not continue writing.
                self.lease_lost.set()
                return

    def start(self):
        self.thread.start()

    def stop(self):
        self.stop_event.set()

        if self.thread.is_alive():
            self.thread.join(timeout=self.interval + 5)

    def is_lease_lost(self) -> bool:
        return self.lease_lost.is_set()


# ---------------------------------------------------------------------
# Load claimed job
# ---------------------------------------------------------------------

def _load_claimed_job(
    transcription_id: int,
) -> tuple[str, str | None, datetime, int, int, bool] | None:
    """Load job metadata using a short-lived database session."""

    db = SessionLocal()

    try:
        transcription = (
            db.query(Transcription)
            .options(joinedload(Transcription.recording))
            .filter(Transcription.id == transcription_id)
            .first()
        )

        if not transcription:
            logger.error("Transcription %s not found", transcription_id)
            return None

        if (
            transcription.status != "processing"
            or transcription.processing_started_at is None
        ):
            logger.warning(
                "Skipping transcription %s with status '%s'",
                transcription_id,
                transcription.status,
            )
            return None

        if not transcription.recording:
            logger.error(
                "Recording missing for transcription %s",
                transcription_id,
            )
            return None

        return (
            str(transcription.recording.file_path),
            transcription.requested_language,
            _as_utc(transcription.processing_started_at),
            transcription.completed_chunks or 0,
            transcription.total_chunks or 0,
            bool(transcription.enable_diarization),
        )

    except Exception:
        db.rollback()
        logger.exception(
            "Unable to load transcription job %s",
            transcription_id,
        )
        raise

    finally:
        db.close()


# ---------------------------------------------------------------------
# Transcript indexing
# ---------------------------------------------------------------------

def _format_chunk_speaker_label(
    raw_speaker_id: object,
    *,
    chunk_index: int,
    total_chunks: int,
) -> str | None:
    """Normalize speaker IDs and namespace multi-chunk labels without collisions."""
    if not isinstance(raw_speaker_id, str):
        return None
    cleaned = raw_speaker_id.strip()
    if not cleaned or cleaned.lower() == "unknown":
        return None

    max_length = 64
    label = f"Chunk-{chunk_index + 1}:{cleaned}" if total_chunks > 1 else cleaned
    if len(label) <= max_length:
        return label

    digest = hashlib.sha256(label.encode("utf-8")).hexdigest()[:8]
    prefix_len = max_length - len(digest) - 1
    return f"{label[:prefix_len]}-{digest}"


def _index_completed_transcript(recording_id: int):
    """
    Index a completed transcript independently of completion persistence.

    Uses the recording owner's active AI credentials via index_transcript(db, recording_id, user_id),
    persists indexing_status/attempts/error safely, and never falls back to Tavya default on BYOK failure.
    """
    from app.services.ai_config_service import handle_runtime_byok_failure
    from app.services.ai_errors import sanitize_indexing_error
    from app.services.knowledge_service import index_transcript

    db = SessionLocal()
    user_id: int | None = None

    try:
        user_id = (
            db.query(Recording.user_id)
            .filter(Recording.id == recording_id)
            .scalar()
        )

        if user_id is None:
            raise RuntimeError(
                f"Could not find owner for recording {recording_id}"
            )

        index_transcript(db, recording_id, user_id)

        transcription = (
            db.query(Transcription)
            .filter(Transcription.recording_id == recording_id)
            .first()
        )
        if transcription is not None:
            transcription.indexing_status = "completed"
            transcription.indexing_error = None
            transcription.indexing_attempts = (
                transcription.indexing_attempts or 0
            ) + 1
            transcription.indexed_at = datetime.now(timezone.utc)
            db.commit()

        logger.info(
            "Successfully indexed transcript for recording %s",
            recording_id,
        )

    except Exception as exc:
        db.rollback()
        if user_id is not None:
            handle_runtime_byok_failure(db, user_id, exc)
        logger.exception(
            "Transcript indexing failed for recording %s",
            recording_id,
        )
        try:
            transcription = (
                db.query(Transcription)
                .filter(Transcription.recording_id == recording_id)
                .first()
            )
            if transcription is not None:
                transcription.indexing_status = "failed"
                transcription.indexing_error = sanitize_indexing_error(exc)
                transcription.indexing_attempts = (
                    transcription.indexing_attempts or 0
                ) + 1
                db.commit()
        except Exception:
            db.rollback()
            logger.exception(
                "Unable to persist indexing failure metadata for recording %s",
                recording_id,
            )

    finally:
        db.close()


def retry_failed_transcript_indexing(max_jobs: int = 5) -> int:
    """
    Retry completed transcripts whose knowledge indexing failed, up to MAX_RETRIES.

    Uses FOR UPDATE SKIP LOCKED so concurrent workers never retry the same job,
    and resolves the recording owner's active AI credentials without fallback.
    """
    db = SessionLocal()
    claimed_recording_ids: list[int] = []

    try:
        candidates = (
            db.query(Transcription)
            .filter(
                Transcription.status == "completed",
                Transcription.indexing_status == "failed",
                Transcription.indexing_attempts < MAX_RETRIES,
            )
            .order_by(
                Transcription.created_at.asc(),
                Transcription.id.asc(),
            )
            .with_for_update(skip_locked=True)
            .limit(max_jobs)
            .all()
        )

        for tx in candidates:
            tx.indexing_status = "processing"
            claimed_recording_ids.append(tx.recording_id)

        db.commit()
    except Exception:
        db.rollback()
        logger.exception("Failed to claim failed transcript indexing jobs")
        raise
    finally:
        db.close()

    for recording_id in claimed_recording_ids:
        _index_completed_transcript(recording_id)

    return len(claimed_recording_ids)


# ---------------------------------------------------------------------
# Existing single-pass completion helper
# Kept for backward compatibility with existing tests and callers.
# ---------------------------------------------------------------------

def _persist_completion(
    transcription_id: int,
    claimed_lease: datetime,
    result: dict,
) -> None:
    """Persist a complete single-pass transcript if the lease still holds."""

    db = SessionLocal()

    try:
        transcription = (
            db.query(Transcription)
            .options(selectinload(Transcription.segments))
            .filter(Transcription.id == transcription_id)
            .with_for_update()
            .first()
        )

        if (
            not transcription
            or transcription.status != "processing"
            or transcription.processing_started_at is None
            or _as_utc(transcription.processing_started_at) != claimed_lease
        ):
            logger.warning(
                "Aborting completion update for transcription %s; "
                "lease no longer active",
                transcription_id,
            )
            db.rollback()
            return

        transcription.segments.clear()
        db.flush()

        for segment in result["segments"]:
            raw_speaker = (
                segment.get("speaker_label")
                if "speaker_label" in segment
                else segment.get("speaker_id")
            )
            speaker_label = _format_chunk_speaker_label(
                raw_speaker,
                chunk_index=0,
                total_chunks=1,
            )
            db.add(
                TranscriptSegment(
                    transcription_id=transcription.id,
                    start_sec=segment["start"],
                    end_sec=segment["end"],
                    text=segment["text"],
                    speaker_label=speaker_label,
                )
            )

        transcription.full_text = result["full_text"]
        transcription.language = result["language"]
        transcription.status = "completed"
        transcription.error_message = None
        transcription.processing_started_at = None
        transcription.heartbeat_at = None
        transcription.completed_at = datetime.now(timezone.utc)

        recording_id = transcription.recording_id

        db.commit()

        logger.info(
            "Transcription job %s completed successfully",
            transcription_id,
        )

    except Exception:
        db.rollback()
        raise

    finally:
        db.close()

    _index_completed_transcript(recording_id)


# ---------------------------------------------------------------------
# Chunk checkpoint persistence
# ---------------------------------------------------------------------

def _reset_transcript_for_fresh_attempt(
    transcription_id: int,
    claimed_lease: datetime,
) -> bool:
    """Clear stale transcript data only when starting from the first chunk."""

    db = SessionLocal()

    try:
        transcription = (
            db.query(Transcription)
            .filter(Transcription.id == transcription_id)
            .with_for_update()
            .first()
        )

        if (
            not transcription
            or transcription.status != "processing"
            or transcription.processing_started_at is None
            or _as_utc(transcription.processing_started_at) != claimed_lease
        ):
            db.rollback()
            return False

        # Never delete data from an interrupted, partially completed job.
        if transcription.completed_chunks > 0:
            db.rollback()
            return True

        db.query(TranscriptSegment).filter(
            TranscriptSegment.transcription_id == transcription_id
        ).delete(synchronize_session=False)

        transcription.full_text = None
        transcription.language = None
        transcription.total_chunks = 0
        transcription.last_completed_chunk = None

        db.commit()
        return True

    except Exception:
        db.rollback()
        logger.exception(
            "Unable to reset transcript for transcription %s",
            transcription_id,
        )
        raise

    finally:
        db.close()
def _persist_chunk_checkpoint(
    transcription_id: int,
    claimed_lease: datetime,
    chunk_index: int,
    total_chunks: int,
    segments: list[dict],
    chunk_text: str,
    language: str | None,
) -> bool:
    """Save one completed chunk and progress atomically."""

    db = SessionLocal()

    try:
        transcription = (
            db.query(Transcription)
            .filter(Transcription.id == transcription_id)
            .with_for_update()
            .first()
        )

        if (
            not transcription
            or transcription.status != "processing"
            or transcription.processing_started_at is None
            or _as_utc(transcription.processing_started_at) != claimed_lease
        ):
            logger.warning(
                "Aborting checkpoint for transcription %s; "
                "lease no longer active",
                transcription_id,
            )
            db.rollback()
            return False

        if total_chunks <= 0 or chunk_index < 0 or chunk_index >= total_chunks:
            raise ValueError("Invalid transcription chunk checkpoint.")

        # Prevent duplicate writes if a chunk was already saved.
        if (
            transcription.last_completed_chunk is not None
            and transcription.last_completed_chunk >= chunk_index
        ):
            db.rollback()
            return True

        expected_index = transcription.completed_chunks or 0

        if chunk_index != expected_index:
            raise ValueError(
                "Transcription chunk checkpoint is out of order."
            )

        if (
            transcription.total_chunks
            and transcription.total_chunks != total_chunks
        ):
            raise ValueError(
                "Transcription chunk count changed during processing."
            )

        for segment in segments:
            db.add(
                TranscriptSegment(
                    transcription_id=transcription_id,
                    start_sec=segment["start"],
                    end_sec=segment["end"],
                    text=segment["text"],
                    speaker_label=segment.get("speaker_label"),
                )
            )

        if chunk_text:
            transcription.full_text = (
                f"{transcription.full_text}\n{chunk_text}"
                if transcription.full_text
                else chunk_text
            )

        if language:
            normalized_requested = normalize_transcription_language(
                transcription.requested_language
            )
            if (
                normalized_requested in CODE_MIXED_LANGUAGE_CANDIDATES
                and transcription.language
                and transcription.language != language
            ):
                transcription.language = normalized_requested
            else:
                transcription.language = language

        transcription.total_chunks = total_chunks
        transcription.completed_chunks = expected_index + 1
        transcription.last_completed_chunk = chunk_index
        transcription.heartbeat_at = datetime.now(timezone.utc)

        db.commit()

        logger.info(
            "Saved chunk %s/%s for transcription %s",
            chunk_index + 1,
            total_chunks,
            transcription_id,
        )

        return True

    except Exception:
        db.rollback()
        logger.exception(
            "Unable to save chunk checkpoint for transcription %s",
            transcription_id,
        )
        raise

    finally:
        db.close()


# ---------------------------------------------------------------------
# Chunked completion
# ---------------------------------------------------------------------

def _persist_chunked_completion(
    transcription_id: int,
    claimed_lease: datetime,
    total_chunks: int,
) -> bool:
    """Mark a fully checkpointed transcription as completed."""

    db = SessionLocal()

    try:
        transcription = (
            db.query(Transcription)
            .filter(Transcription.id == transcription_id)
            .with_for_update()
            .first()
        )

        if (
            not transcription
            or transcription.status != "processing"
            or transcription.processing_started_at is None
            or _as_utc(transcription.processing_started_at) != claimed_lease
        ):
            logger.warning(
                "Aborting finalization for transcription %s; "
                "lease no longer active",
                transcription_id,
            )
            db.rollback()
            return False

        if (
            transcription.completed_chunks != total_chunks
            or transcription.total_chunks != total_chunks
        ):
            raise ValueError(
                "Cannot complete transcription before all chunks are saved."
            )

        recording_id = transcription.recording_id

        transcription.status = "completed"
        transcription.error_message = None
        transcription.processing_started_at = None
        transcription.heartbeat_at = None
        transcription.completed_at = datetime.now(timezone.utc)

        db.commit()

        logger.info(
            "Chunked transcription %s completed successfully",
            transcription_id,
        )

    except Exception:
        db.rollback()
        logger.exception(
            "Unable to finalize transcription %s",
            transcription_id,
        )
        raise

    finally:
        db.close()

    _index_completed_transcript(recording_id)
    return True


# ---------------------------------------------------------------------
# Failure persistence
# ---------------------------------------------------------------------

def _persist_failure(
    transcription_id: int,
    claimed_lease: datetime,
    safe_error_message: str,
) -> None:
    """Persist sanitized failure state only if the lease still matches."""

    db = SessionLocal()

    try:
        failed_transcription = (
            db.query(Transcription)
            .filter(Transcription.id == transcription_id)
            .with_for_update()
            .first()
        )

        if (
            not failed_transcription
            or failed_transcription.status != "processing"
            or failed_transcription.processing_started_at is None
            or _as_utc(failed_transcription.processing_started_at) != claimed_lease
        ):
            logger.warning(
                "Skipping failure update for transcription %s; "
                "lease no longer active",
                transcription_id,
            )
            db.rollback()
            return

        failed_transcription.status = "failed"
        failed_transcription.error_message = safe_error_message[:2000]
        failed_transcription.processing_started_at = None
        failed_transcription.heartbeat_at = None

        db.commit()

    except Exception:
        db.rollback()
        logger.exception(
            "Unable to persist failure status for transcription %s",
            transcription_id,
        )

    finally:
        db.close()


# ---------------------------------------------------------------------
# Main chunked transcription processing
# ---------------------------------------------------------------------

def process_transcription(transcription_id: int):
    """Convert, split, transcribe and checkpoint audio chunks."""

    claimed = _load_claimed_job(transcription_id)

    if claimed is None:
        return

    (
        raw_file_path,
        requested_language,
        claimed_lease,
        completed_chunks,
        previous_total_chunks,
        enable_diarization,
    ) = claimed

    # Clear stale transcript data only for a fresh attempt.
    # A resumed attempt keeps its already checkpointed chunks.
    if completed_chunks == 0:
        reset = _reset_transcript_for_fresh_attempt(
            transcription_id=transcription_id,
            claimed_lease=claimed_lease,
        )

        if not reset:
            logger.warning(
                "Stopping transcription %s because its lease is no longer active",
                transcription_id,
            )
            return

    processed_audio_path = None
    chunk_directory = None
    heartbeat = _Heartbeat(transcription_id, claimed_lease)

    heartbeat.start()

    try:
        source_audio_path = _validate_source_audio_path(raw_file_path)

        processing_directory = settings.AUDIO_STORAGE_DIR / "_processing"
        processing_directory.mkdir(parents=True, exist_ok=True)

        unique_id = uuid4().hex

        processed_audio_path = processing_directory / f"{unique_id}.wav"
        chunk_directory = processing_directory / f"{unique_id}_chunks"

        # Normalize source audio into a WAV file.
        convert_to_wav(
            source_path=source_audio_path,
            output_path=processed_audio_path,
        )

        if heartbeat.is_lease_lost():
            return

        # Split normalized WAV into smaller chunks.
        chunks = split_audio_into_chunks(
            audio_file_path=processed_audio_path,
            output_dir=chunk_directory,
        )

        total_chunks = len(chunks)

        if total_chunks == 0:
            raise ValueError("Audio contains no transcribable chunks.")

        if previous_total_chunks and previous_total_chunks != total_chunks:
            raise ValueError(
                "Audio chunk count changed since the previous processing attempt."
            )

        if completed_chunks > total_chunks:
            raise ValueError("Saved transcription checkpoint is invalid.")

        logger.info(
            "Processing transcription %s: %s total chunks, "
            "resuming from chunk %s",
            transcription_id,
            total_chunks,
            completed_chunks,
        )

        # Resume from the first unfinished chunk.
        for chunk in chunks:
            chunk_index = chunk["chunk_index"]

            if chunk_index < completed_chunks:
                logger.info(
                    "Skipping completed chunk %s for transcription %s",
                    chunk_index,
                    transcription_id,
                )
                continue

            if heartbeat.is_lease_lost():
                logger.warning(
                    "Stopping transcription %s because its lease was lost",
                    transcription_id,
                )
                return

            if enable_diarization:
                chunk_result = transcribe_audio_with_diarization(
                    audio_file_path=str(chunk["file_path"]),
                    language=requested_language,
                )
            else:
                chunk_result = transcribe_audio(
                    audio_file_path=str(chunk["file_path"]),
                    language=requested_language,
                )

            if heartbeat.is_lease_lost():
                logger.warning(
                    "Discarding chunk %s output because lease was lost",
                    chunk_index,
                )
                return

            chunk_start = float(chunk["start_sec"])

            # Azure timestamps are relative to the current chunk.
            # Convert them to recording-relative timestamps.
            adjusted_segments = []

            for segment in chunk_result.get("segments", []):
                speaker_label = (
                    _format_chunk_speaker_label(
                        segment.get("speaker_id"),
                        chunk_index=chunk_index,
                        total_chunks=total_chunks,
                    )
                    if enable_diarization
                    else None
                )
                adjusted_segments.append({
                    "start": round(
                        chunk_start + float(segment["start"]),
                        3,
                    ),
                    "end": round(
                        chunk_start + float(segment["end"]),
                        3,
                    ),
                    "text": segment["text"],
                    "speaker_label": speaker_label,
                })

            if enable_diarization:
                chunk_speakers = sorted(
                    {
                        seg["speaker_label"]
                        for seg in adjusted_segments
                        if seg["speaker_label"] is not None
                    }
                )
                logger.info(
                    "Transcription %s chunk %s/%s diarized %s segments across %s distinct speakers %s",
                    transcription_id,
                    chunk_index + 1,
                    total_chunks,
                    len(adjusted_segments),
                    len(chunk_speakers),
                    chunk_speakers,
                )

            chunk_text = chunk_result.get("full_text") or " ".join(
                segment["text"]
                for segment in adjusted_segments
            )

            saved = _persist_chunk_checkpoint(
                transcription_id=transcription_id,
                claimed_lease=claimed_lease,
                chunk_index=chunk_index,
                total_chunks=total_chunks,
                segments=adjusted_segments,
                chunk_text=chunk_text,
                language=chunk_result.get("language"),
            )

            if not saved:
                logger.warning(
                    "Stopping transcription %s because checkpoint "
                    "could not be saved",
                    transcription_id,
                )
                return

        if heartbeat.is_lease_lost():
            return

        # Finalize only after every chunk has been checkpointed.
        _persist_chunked_completion(
            transcription_id=transcription_id,
            claimed_lease=claimed_lease,
            total_chunks=total_chunks,
        )

    except Exception as exc:
        logger.exception(
            "Transcription job %s failed",
            transcription_id,
        )

        if not heartbeat.is_lease_lost():
            _persist_failure(
                transcription_id,
                claimed_lease,
                _sanitize_worker_error(exc),
            )

    finally:
        heartbeat.stop()

        if processed_audio_path:
            try:
                processed_audio_path.unlink(missing_ok=True)

            except OSError:
                logger.warning(
                    "Could not delete temporary file: %s",
                    processed_audio_path,
                )

        if chunk_directory:
            try:
                shutil.rmtree(chunk_directory, ignore_errors=True)

            except OSError:
                logger.warning(
                    "Could not delete temporary chunk directory: %s",
                    chunk_directory,
                )


# ---------------------------------------------------------------------
# Recovery of interrupted jobs
# ---------------------------------------------------------------------

def recover_interrupted_jobs(
    stale_after_seconds: int | None = None,
    now: datetime | None = None,
) -> int:
    """Requeue stale processing jobs without deleting saved checkpoints."""

    timeout_seconds = (
        settings.WORKER_STALE_JOB_SECONDS
        if stale_after_seconds is None
        else stale_after_seconds
    )

    if timeout_seconds <= 0:
        raise ValueError("stale_after_seconds must be positive.")

    reference_time = now if now is not None else datetime.now(timezone.utc)

    if reference_time.tzinfo is None:
        reference_time = reference_time.replace(tzinfo=timezone.utc)

    cutoff = reference_time - timedelta(seconds=timeout_seconds)

    db = SessionLocal()

    try:
        interrupted_jobs = (
            db.query(Transcription)
            .filter(
                Transcription.status == "processing",
                or_(
                    Transcription.heartbeat_at <= cutoff,
                    (
                        Transcription.heartbeat_at.is_(None)
                        & (
                            Transcription.processing_started_at.is_(None)
                            | (Transcription.processing_started_at <= cutoff)
                        )
                    ),
                ),
            )
            .order_by(
                Transcription.created_at.asc(),
                Transcription.id.asc(),
            )
            .with_for_update(skip_locked=True)
            .all()
        )

        requeued_count = 0
        exhausted_count = 0

        for job in interrupted_jobs:
            if job.retry_count < MAX_RETRIES:
                job.retry_count += 1
                job.status = "pending"
                job.processing_started_at = None
                job.heartbeat_at = None

                # Preserve completed_chunks, last_completed_chunk,
                # full_text and existing segments for resume.
                job.error_message = (
                    "Previous worker stopped before completing this job. "
                    "Job has been queued again."
                )

                requeued_count += 1

            else:
                job.status = "failed"
                job.processing_started_at = None
                job.heartbeat_at = None

                job.error_message = (
                    "Transcription stopped responding and exceeded "
                    "the maximum retry limit."
                )

                exhausted_count += 1

        db.commit()

        logger.info(
            "Recovered %s stale transcription jobs "
            "(%s requeued, %s failed).",
            len(interrupted_jobs),
            requeued_count,
            exhausted_count,
        )

        return len(interrupted_jobs)

    except Exception:
        db.rollback()
        logger.exception("Failed to recover interrupted jobs")
        raise

    finally:
        db.close()


# ---------------------------------------------------------------------
# Worker loop
# ---------------------------------------------------------------------

def run_worker(max_iterations: int | None = None):
    """Continuously claim, process and recover transcription and re-index jobs."""
    from app.worker.reindex_worker import (
        claim_next_reindex_job,
        process_reindex_job,
        recover_interrupted_reindex_jobs,
    )

    logger.info("VoiceNote transcription worker started.")
    _shutdown_requested.clear()

    previous_sigint = None
    previous_sigterm = None
    install_signals = threading.current_thread() is threading.main_thread()
    if install_signals:
        previous_sigint = signal.getsignal(signal.SIGINT)
        signal.signal(signal.SIGINT, _handle_shutdown_signal)
        if hasattr(signal, "SIGTERM"):
            previous_sigterm = signal.getsignal(signal.SIGTERM)
            signal.signal(signal.SIGTERM, _handle_shutdown_signal)

    try:
        recover_interrupted_jobs()
        recover_interrupted_reindex_jobs()
        retry_failed_transcript_indexing()

        last_recovery_at = time.monotonic()
        iterations = 0

        while (
            not _shutdown_requested.is_set()
            and (max_iterations is None or iterations < max_iterations)
        ):
            iterations += 1

            try:
                now_mono = time.monotonic()

                if (
                    now_mono - last_recovery_at
                    >= settings.WORKER_RECOVERY_INTERVAL_SECONDS
                ):
                    recover_interrupted_jobs()
                    recover_interrupted_reindex_jobs()
                    retry_failed_transcript_indexing()
                    last_recovery_at = now_mono

                transcription_id = claim_next_job()

                if transcription_id is not None:
                    process_transcription(transcription_id)
                    continue

                reindex_job_id = claim_next_reindex_job()
                if reindex_job_id is not None:
                    process_reindex_job(
                        reindex_job_id,
                        should_stop=_shutdown_requested.is_set,
                        yield_on_pending_transcription=True,
                    )
                    continue

                time.sleep(settings.WORKER_POLL_INTERVAL_SECONDS)

            except KeyboardInterrupt:
                logger.info("Worker shutting down.")
                break

            except Exception:
                logger.exception("Unexpected worker error")
                time.sleep(settings.WORKER_POLL_INTERVAL_SECONDS)
    finally:
        if install_signals:
            if previous_sigint is not None:
                signal.signal(signal.SIGINT, previous_sigint)
            if hasattr(signal, "SIGTERM") and previous_sigterm is not None:
                signal.signal(signal.SIGTERM, previous_sigterm)
        _shutdown_requested.clear()


if __name__ == "__main__":
    run_worker()
