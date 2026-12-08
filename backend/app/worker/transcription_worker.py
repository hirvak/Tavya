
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


def process_transcription(transcription_id: int):
    """Convert audio, call Azure Speech and save the transcript."""

    db = SessionLocal()
    processed_audio_path = None

    try:
        transcription = (
            db.query(Transcription)
            .options(joinedload(Transcription.recording))
            .filter(Transcription.id == transcription_id)
            .first()
        )

        if not transcription:
            logger.error("Transcription %s not found", transcription_id)
            return

        audio_path = Path(transcription.recording.file_path)

        if not audio_path.is_file():
            raise FileNotFoundError("Original audio file not found.")

        processed_audio_path = (
            settings.AUDIO_STORAGE_DIR
            / "_processing"
            / f"{uuid4().hex}.wav"
        )

        convert_to_wav(
            source_path=audio_path,
            output_path=processed_audio_path,
        )

        result = transcribe_audio(
            audio_file_path=str(processed_audio_path),
            language=transcription.requested_language,
        )

        transcription.full_text = result["full_text"]
        transcription.language = result["language"]
        transcription.status = "completed"
        transcription.error_message = None
        transcription.processing_started_at = None
        transcription.completed_at = datetime.now(timezone.utc)

        for segment in result["segments"]:
            db.add(
                TranscriptSegment(
                    transcription_id=transcription.id,
                    start_sec=segment["start"],
                    end_sec=segment["end"],
                    text=segment["text"],
                )
            )

        db.commit()

        logger.info(
            "Transcription job %s completed successfully",
            transcription_id,
        )

    except Exception as exc:
        db.rollback()

        failed_transcription = (
            db.query(Transcription)
            .filter(Transcription.id == transcription_id)
            .first()
        )

        if failed_transcription:
            failed_transcription.status = "failed"
            failed_transcription.error_message = str(exc)[:2000]
            failed_transcription.processing_started_at = None
            db.commit()

        logger.exception(
            "Transcription job %s failed",
            transcription_id,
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

        db.close()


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
