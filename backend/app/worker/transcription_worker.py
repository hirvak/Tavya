
import logging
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
from app.services.audio_processing import convert_to_wav
from app.services.azure_speech_service import transcribe_audio


logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s - %(levelname)s - %(message)s",
)

logger = logging.getLogger(__name__)


def claim_next_job():
    """Find and claim one pending transcription job."""

    db = SessionLocal()

    try:
        transcription = (
            db.query(Transcription)
            .filter(Transcription.status == "pending")
            .order_by(Transcription.created_at.asc(), Transcription.id.asc())
            .with_for_update(skip_locked=True)
            .first()
        )

        if not transcription:
            db.rollback()
            return None

        transcription.status = "processing"
        transcription.processing_started_at = datetime.now(timezone.utc)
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


_SAFE_FFMPEG_VALUE_ERRORS = frozenset({
    "Unable to convert this audio file.",
    "Audio conversion timed out.",
})


class _MissingSourceAudioError(FileNotFoundError):
    """Internal marker error for missing source audio files."""


def _as_utc(dt: datetime) -> datetime:
    """Normalize a datetime to UTC for consistent lease comparisons."""

    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)

    return dt.astimezone(timezone.utc)


def _sanitize_worker_error(exc: Exception) -> str:
    """Map worker exceptions to safe user-facing messages without internal details."""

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
    """Resolve source audio path and ensure it remains within AUDIO_STORAGE_DIR."""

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


def _load_claimed_job(
    transcription_id: int,
) -> tuple[str, str | None, datetime] | None:
    """Load claimed job metadata in a short-lived read session before external work."""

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
            logger.error("Recording missing for transcription %s", transcription_id)
            return None

        return (
            str(transcription.recording.file_path),
            transcription.requested_language,
            _as_utc(transcription.processing_started_at),
        )

    except Exception:
        db.rollback()
        logger.exception("Unable to load transcription job %s", transcription_id)
        raise

    finally:
        db.close()


def _persist_completion(
    transcription_id: int,
    claimed_lease: datetime,
    result: dict,
) -> None:
    """Persist transcript segments and completion status if lease ownership still holds."""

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
                "Aborting completion update for transcription %s; lease no longer active",
                transcription_id,
            )
            db.rollback()
            return

        transcription.segments.clear()
        db.flush()

        for segment in result["segments"]:
            db.add(
                TranscriptSegment(
                    transcription_id=transcription.id,
                    start_sec=segment["start"],
                    end_sec=segment["end"],
                    text=segment["text"],
                )
            )

        transcription.full_text = result["full_text"]
        transcription.language = result["language"]
        transcription.status = "completed"
        transcription.error_message = None
        transcription.processing_started_at = None
        transcription.completed_at = datetime.now(timezone.utc)

        # Save the completed transcription first.
        db.commit()

        logger.info(
            "Transcription job %s completed successfully",
            transcription_id,
        )

        # Save the recording ID before indexing.
        recording_id = transcription.recording_id

        # Index the completed transcript separately.
        # Indexing failures must not affect transcription completion.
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

            from app.services.knowledge_service import index_transcript

            index_transcript(db, recording_id, user_id)

            logger.info(
                "Successfully indexed transcript for recording %s",
                recording_id,
            )

        except Exception:
            db.rollback()
            logger.exception(
                "Transcript indexing failed for recording %s",
                recording_id,
            )

    except Exception:
        db.rollback()
        raise

    finally:
        db.close()


def _persist_failure(
    transcription_id: int,
    claimed_lease: datetime,
    safe_error_message: str,
) -> None:
    """Persist sanitized failure state in a fresh session if lease still matches."""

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
                "Skipping failure update for transcription %s; lease no longer active",
                transcription_id,
            )
            db.rollback()
            return

        failed_transcription.status = "failed"
        failed_transcription.error_message = safe_error_message[:2000]
        failed_transcription.processing_started_at = None

        db.commit()

    except Exception:
        try:
            db.rollback()
        except Exception:
            pass

        logger.exception(
            "Unable to persist failure status for transcription %s",
            transcription_id,
        )

    finally:
        try:
            db.close()
        except Exception:
            pass


def process_transcription(transcription_id: int):
    """Convert audio, call Azure Speech, and persist transcript using fenced short sessions."""

    claimed = _load_claimed_job(transcription_id)

    if claimed is None:
        return

    raw_file_path, requested_language, claimed_lease = claimed
    processed_audio_path = None

    try:
        source_audio_path = _validate_source_audio_path(raw_file_path)

        processed_audio_path = (
            settings.AUDIO_STORAGE_DIR
            / "_processing"
            / f"{uuid4().hex}.wav"
        )

        convert_to_wav(
            source_path=source_audio_path,
            output_path=processed_audio_path,
        )

        result = transcribe_audio(
            audio_file_path=str(processed_audio_path),
            language=requested_language,
        )

        _persist_completion(transcription_id, claimed_lease, result)

    except Exception as exc:
        logger.exception(
            "Transcription job %s failed",
            transcription_id,
        )

        _persist_failure(
            transcription_id,
            claimed_lease,
            _sanitize_worker_error(exc),
        )

    finally:
        if processed_audio_path:
            try:
                processed_audio_path.unlink(missing_ok=True)

            except OSError:
                logger.warning(
                    "Could not delete temporary file: %s",
                    processed_audio_path,
                )


def recover_interrupted_jobs(
    stale_after_seconds: int | None = None,
    now: datetime | None = None,
) -> int:
    """Requeue stale processing jobs within retry limits and fail exhausted ones."""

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
            .options(selectinload(Transcription.segments))
            .filter(
                Transcription.status == "processing",
                or_(
                    Transcription.processing_started_at.is_(None),
                    Transcription.processing_started_at <= cutoff,
                ),
            )
            .order_by(Transcription.created_at.asc(), Transcription.id.asc())
            .with_for_update(skip_locked=True)
            .all()
        )

        requeued_count = 0
        exhausted_count = 0

        for job in interrupted_jobs:
            if job.retry_count < MAX_RETRIES:
                job.retry_count += 1
                job.segments.clear()
                job.status = "pending"
                job.processing_started_at = None
                job.error_message = (
                    "Previous worker stopped before completing this job. "
                    "Job has been queued again."
                )
                requeued_count += 1

            else:
                job.status = "failed"
                job.processing_started_at = None
                job.error_message = (
                    "Transcription stopped responding and exceeded "
                    "the maximum retry limit."
                )
                exhausted_count += 1

        db.commit()

        logger.info(
            "Recovered %s stale transcription jobs (%s requeued, %s failed).",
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


def run_worker(max_iterations: int | None = None):
    """Continuously look for pending transcription jobs and recover stale leases."""

    logger.info("VoiceNote transcription worker started.")

    recover_interrupted_jobs()
    last_recovery_at = time.monotonic()
    iterations = 0

    while max_iterations is None or iterations < max_iterations:
        iterations += 1

        try:
            now_mono = time.monotonic()

            if now_mono - last_recovery_at >= settings.WORKER_RECOVERY_INTERVAL_SECONDS:
                recover_interrupted_jobs()
                last_recovery_at = now_mono

            transcription_id = claim_next_job()

            if transcription_id is None:
                time.sleep(settings.WORKER_POLL_INTERVAL_SECONDS)
                continue

            process_transcription(transcription_id)

        except KeyboardInterrupt:
            logger.info("Worker shutting down.")
            break

        except Exception:
            logger.exception("Unexpected worker error")
            time.sleep(settings.WORKER_POLL_INTERVAL_SECONDS)


if __name__ == "__main__":
    run_worker()
