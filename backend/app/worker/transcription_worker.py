
import logging
import time
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

from sqlalchemy.orm import joinedload

from app.core.config import settings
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

POLL_INTERVAL = 3


def claim_next_job():
    """Find and claim one pending transcription job."""

    db = SessionLocal()

    try:
        transcription = (
            db.query(Transcription)
            .filter(Transcription.status == "pending")
            .order_by(Transcription.created_at.asc())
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


def recover_interrupted_jobs():
    """Requeue jobs left processing after a worker interruption."""

    db = SessionLocal()

    try:
        interrupted_jobs = (
            db.query(Transcription)
            .filter(Transcription.status == "processing")
            .all()
        )

        for job in interrupted_jobs:
            job.status = "pending"
            job.processing_started_at = None
            job.error_message = (
                "Previous worker stopped before completing this job. "
                "Job has been queued again."
            )

        db.commit()

        logger.info(
            "Recovered %s interrupted transcription jobs.",
            len(interrupted_jobs),
        )

    except Exception:
        db.rollback()
        logger.exception("Failed to recover interrupted jobs")
        raise

    finally:
        db.close()


def run_worker():
    """Continuously look for pending transcription jobs."""

    logger.info("VoiceNote transcription worker started.")

    recover_interrupted_jobs()

    while True:
        try:
            transcription_id = claim_next_job()

            if transcription_id is None:
                time.sleep(POLL_INTERVAL)
                continue

            process_transcription(transcription_id)

        except KeyboardInterrupt:
            logger.info("Worker shutting down.")
            break

        except Exception:
            logger.exception("Unexpected worker error")
            time.sleep(POLL_INTERVAL)


if __name__ == "__main__":
    run_worker()
