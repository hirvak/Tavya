"""Background knowledge re-indexing worker with lease, heartbeat, and yield support."""

from __future__ import annotations

from collections.abc import Callable
from datetime import datetime, timedelta, timezone
import logging
import threading

from sqlalchemy import or_

from app.core.config import settings
from app.core.constants import MAX_RETRIES
from app.core.encryption import CredentialDecryptionError, EncryptionConfigError
from app.models.knowledge_reindex_job import KnowledgeReindexJob
from app.models.transcription import Transcription
from app.services.ai_config_service import (
    handle_runtime_byok_failure,
    resolve_user_openai_config,
)
from app.services.ai_errors import (
    AIProviderResponseError,
    UserAIConfigError,
    sanitize_indexing_error,
)
from app.services.azure_openai_service import (
    ResolvedAzureOpenAIConfig,
    close_openai_client,
    get_azure_openai_client,
)
from app.services.knowledge_service import (
    collect_user_reindex_plan,
    index_note,
    index_transcript,
    resolve_embedding_metadata,
)

logger = logging.getLogger(__name__)

_FATAL_REINDEX_ERRORS = (
    UserAIConfigError,
    EncryptionConfigError,
    CredentialDecryptionError,
    AIProviderResponseError,
    RuntimeError,
)

_CONFIG_CHANGED_MESSAGE = (
    "AI configuration changed while re-indexing was in progress. "
    "Start a new re-index job to apply your updated settings."
)


def _verify_active_job_config(
    user_id: int,
    expected_config: ResolvedAzureOpenAIConfig,
) -> tuple[bool, str | None]:
    """Re-verify in a short DB session that the user's AI config matches expected_config."""
    db = _open_session()
    try:
        current_config = resolve_user_openai_config(db, user_id)
    except Exception as exc:
        db.rollback()
        safe_err = (
            "AI embedding service is not configured."
            if isinstance(exc, RuntimeError)
            else sanitize_indexing_error(exc)
        )
        return False, safe_err
    finally:
        db.close()

    if current_config != expected_config:
        return False, _CONFIG_CHANGED_MESSAGE

    return True, None


def _open_session():
    """Open a DB session using transcription_worker.SessionLocal so test overrides apply."""
    from app.worker import transcription_worker

    return transcription_worker.SessionLocal()


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def has_pending_transcription() -> bool:
    """Return True if at least one transcription job is queued as pending."""
    db = _open_session()
    try:
        return (
            db.query(Transcription.id)
            .filter(Transcription.status == "pending")
            .first()
            is not None
        )
    finally:
        db.close()


def claim_next_reindex_job() -> int | None:
    """Find and claim one pending knowledge re-index job."""
    db = _open_session()
    try:
        job = (
            db.query(KnowledgeReindexJob)
            .filter(KnowledgeReindexJob.status == "pending")
            .order_by(
                KnowledgeReindexJob.created_at.asc(),
                KnowledgeReindexJob.id.asc(),
            )
            .with_for_update(skip_locked=True)
            .first()
        )
        if job is None:
            db.rollback()
            return None

        now = datetime.now(timezone.utc)
        job.status = "processing"
        job.processing_started_at = now
        job.heartbeat_at = now
        job.error_message = None

        job_id = job.id
        db.commit()
        logger.info("Claimed knowledge re-index job %s", job_id)
        return job_id
    except Exception:
        db.rollback()
        logger.exception("Unable to claim knowledge re-index job")
        raise
    finally:
        db.close()


def _update_reindex_job_heartbeat(
    job_id: int,
    claimed_lease: datetime,
) -> bool:
    """Update heartbeat only if this worker still owns the claimed lease."""
    db = _open_session()
    try:
        job = (
            db.query(KnowledgeReindexJob)
            .filter(
                KnowledgeReindexJob.id == job_id,
                KnowledgeReindexJob.status == "processing",
                KnowledgeReindexJob.processing_started_at == claimed_lease,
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
        logger.exception("Unable to update heartbeat for re-index job %s", job_id)
        raise
    finally:
        db.close()


class _ReindexHeartbeat:
    """Maintain lease heartbeat while a knowledge re-index job is running."""

    def __init__(self, job_id: int, claimed_lease: datetime):
        self.job_id = job_id
        self.claimed_lease = claimed_lease
        self.stop_event = threading.Event()
        self.lease_lost = threading.Event()
        self.interval = max(
            1,
            min(30, settings.WORKER_STALE_JOB_SECONDS // 3),
        )
        self.thread = threading.Thread(
            target=self._run,
            name=f"reindex-heartbeat-{job_id}",
            daemon=True,
        )

    def _run(self) -> None:
        while not self.stop_event.wait(self.interval):
            try:
                updated = _update_reindex_job_heartbeat(
                    self.job_id,
                    self.claimed_lease,
                )
                if not updated:
                    logger.warning("Worker lost lease for re-index job %s", self.job_id)
                    self.lease_lost.set()
                    return
            except Exception:
                logger.exception("Heartbeat failed for re-index job %s", self.job_id)
                self.lease_lost.set()
                return

    def start(self) -> None:
        self.thread.start()

    def stop(self) -> None:
        self.stop_event.set()
        if self.thread.is_alive():
            self.thread.join(timeout=self.interval + 5)

    def is_lease_lost(self) -> bool:
        return self.lease_lost.is_set()


def recover_interrupted_reindex_jobs(
    stale_after_seconds: int | None = None,
    now: datetime | None = None,
) -> int:
    """Requeue stale processing re-index jobs while preserving committed item progress."""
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

    db = _open_session()
    try:
        interrupted_jobs = (
            db.query(KnowledgeReindexJob)
            .filter(
                KnowledgeReindexJob.status == "processing",
                or_(
                    KnowledgeReindexJob.heartbeat_at <= cutoff,
                    (
                        KnowledgeReindexJob.heartbeat_at.is_(None)
                        & (
                            KnowledgeReindexJob.processing_started_at.is_(None)
                            | (KnowledgeReindexJob.processing_started_at <= cutoff)
                        )
                    ),
                ),
            )
            .order_by(
                KnowledgeReindexJob.created_at.asc(),
                KnowledgeReindexJob.id.asc(),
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
                job.error_message = (
                    "Previous worker stopped before completing this re-index job. "
                    "Job has been queued again."
                )
                requeued_count += 1
            else:
                job.status = "failed"
                job.processing_started_at = None
                job.heartbeat_at = None
                job.completed_at = reference_time
                job.error_message = (
                    "Knowledge re-indexing stopped responding and exceeded "
                    "the maximum retry limit."
                )
                exhausted_count += 1

        db.commit()
        logger.info(
            "Recovered %s stale re-index jobs (%s requeued, %s failed).",
            len(interrupted_jobs),
            requeued_count,
            exhausted_count,
        )
        return len(interrupted_jobs)
    except Exception:
        db.rollback()
        logger.exception("Failed to recover interrupted re-index jobs")
        raise
    finally:
        db.close()


def _mark_job_failed(
    job_id: int,
    claimed_lease: datetime,
    error_message: str,
    *,
    failed_during_item: bool = False,
) -> None:
    db = _open_session()
    try:
        job = (
            db.query(KnowledgeReindexJob)
            .filter(
                KnowledgeReindexJob.id == job_id,
                KnowledgeReindexJob.status == "processing",
                KnowledgeReindexJob.processing_started_at == claimed_lease,
            )
            .with_for_update()
            .first()
        )
        if job is None:
            db.rollback()
            return
        if failed_during_item:
            job.processed_items += 1
            job.failed_items += 1
        job.status = "failed"
        job.error_message = error_message[:500]
        job.processing_started_at = None
        job.heartbeat_at = None
        job.completed_at = datetime.now(timezone.utc)
        db.commit()
    except Exception:
        db.rollback()
        logger.exception("Failed to mark re-index job %s as failed", job_id)
    finally:
        db.close()


def _release_job_lease(
    job_id: int,
    claimed_lease: datetime,
    error_message: str | None = None,
) -> bool:
    """Return a processing job back to pending while keeping committed progress."""
    db = _open_session()
    try:
        job = (
            db.query(KnowledgeReindexJob)
            .filter(
                KnowledgeReindexJob.id == job_id,
                KnowledgeReindexJob.status == "processing",
                KnowledgeReindexJob.processing_started_at == claimed_lease,
            )
            .with_for_update()
            .first()
        )
        if job is None:
            db.rollback()
            return False
        job.status = "pending"
        job.processing_started_at = None
        job.heartbeat_at = None
        if error_message is not None:
            job.error_message = error_message[:500]
        db.commit()
        return True
    except Exception:
        db.rollback()
        logger.exception("Failed to release lease for re-index job %s", job_id)
        return False
    finally:
        db.close()


def _finalize_job(
    job_id: int,
    claimed_lease: datetime,
    *,
    last_item_error: str | None = None,
) -> None:
    db = _open_session()
    try:
        job = (
            db.query(KnowledgeReindexJob)
            .filter(
                KnowledgeReindexJob.id == job_id,
                KnowledgeReindexJob.status == "processing",
                KnowledgeReindexJob.processing_started_at == claimed_lease,
            )
            .with_for_update()
            .first()
        )
        if job is None:
            db.rollback()
            return

        now = datetime.now(timezone.utc)
        if job.failed_items > 0:
            job.status = "failed"
            job.error_message = (
                last_item_error
                or f"{job.failed_items} item(s) failed to re-index."
            )[:500]
        else:
            job.status = "completed"
            job.error_message = None
            if job.total_items > 0 and job.processed_items < job.total_items:
                job.processed_items = job.total_items
            if job.total_chunks > 0 and job.processed_chunks < job.total_chunks:
                job.processed_chunks = job.total_chunks

        job.processing_started_at = None
        job.heartbeat_at = None
        job.completed_at = now
        db.commit()
    except Exception:
        db.rollback()
        logger.exception("Failed to finalize re-index job %s", job_id)
        raise
    finally:
        db.close()


def _record_item_outcome(
    job_id: int,
    claimed_lease: datetime,
    *,
    succeeded: bool,
    chunks_count: int = 0,
    transcription_id: int | None = None,
    error_message: str | None = None,
) -> bool:
    """Persist per-item progress and optional transcript indexing metadata."""
    db = _open_session()
    try:
        now = datetime.now(timezone.utc)
        job = (
            db.query(KnowledgeReindexJob)
            .filter(
                KnowledgeReindexJob.id == job_id,
                KnowledgeReindexJob.status == "processing",
                KnowledgeReindexJob.processing_started_at == claimed_lease,
            )
            .with_for_update()
            .first()
        )
        if job is None:
            db.rollback()
            return False

        job.processed_items += 1
        job.heartbeat_at = now
        if succeeded:
            job.succeeded_items += 1
            job.processed_chunks += max(0, chunks_count)
        else:
            job.failed_items += 1

        if transcription_id is not None:
            tx = (
                db.query(Transcription)
                .filter(Transcription.id == transcription_id)
                .first()
            )
            if tx is not None:
                tx.indexing_attempts = (tx.indexing_attempts or 0) + 1
                if succeeded:
                    tx.indexing_status = "completed"
                    tx.indexing_error = None
                    tx.indexed_at = now
                else:
                    tx.indexing_status = "failed"
                    tx.indexing_error = (error_message or "Knowledge indexing failed.")[:500]

        db.commit()
        return True
    except Exception:
        db.rollback()
        logger.exception("Failed to record outcome for re-index job %s", job_id)
        raise
    finally:
        db.close()


def process_reindex_job(
    job_id: int,
    *,
    should_stop: Callable[[], bool] | None = None,
    yield_on_pending_transcription: bool = True,
) -> None:
    """Execute a claimed knowledge re-index job without open DB transactions during API calls."""
    # Phase 1: Read job metadata & plan in a short-lived DB session.
    db = _open_session()
    try:
        job = (
            db.query(KnowledgeReindexJob)
            .filter(KnowledgeReindexJob.id == job_id)
            .first()
        )
        if job is None:
            logger.error("Knowledge re-index job %s not found", job_id)
            return
        if job.status != "processing" or job.processing_started_at is None:
            logger.warning(
                "Skipping re-index job %s with status '%s'",
                job_id,
                job.status,
            )
            return

        user_id = job.user_id
        force = bool(job.force)
        prior_processed = job.processed_items or 0
        claimed_lease = _as_utc(job.processing_started_at)

        try:
            active_config = resolve_user_openai_config(db, user_id)
            provider, model, profile_hash = resolve_embedding_metadata(active_config)
        except Exception as exc:
            db.rollback()
            safe_err = (
                "AI embedding service is not configured."
                if isinstance(exc, RuntimeError)
                else sanitize_indexing_error(exc)
            )
            _mark_job_failed(job_id, claimed_lease, safe_err)
            return

        config_changed_before_resume = (
            job.target_provider != provider
            or job.target_model != model
            or job.target_profile_hash != profile_hash
        )
        if config_changed_before_resume and prior_processed > 0:
            db.rollback()
            _mark_job_failed(job_id, claimed_lease, _CONFIG_CHANGED_MESSAGE)
            return

        note_items, transcript_items, planned_items, planned_chunks = collect_user_reindex_plan(
            db,
            user_id=user_id,
            force=force,
            provider=provider,
            model=model,
            profile_hash=profile_hash,
        )

        if config_changed_before_resume:
            job.target_provider = provider
            job.target_model = model
            job.target_profile_hash = profile_hash
            job.total_items = planned_items
            job.total_chunks = planned_chunks
            db.commit()
        elif job.total_items == 0 and planned_items > 0:
            job.total_items = planned_items
            job.total_chunks = planned_chunks
            db.commit()

        work_items: list[tuple[str, int, int | None, int]] = [
            ("note", note_id, None, chunk_count)
            for note_id, chunk_count in note_items
        ] + [
            ("transcript", tx_id, recording_id, chunk_count)
            for tx_id, recording_id, chunk_count in transcript_items
        ]

        if force and prior_processed > 0:
            work_items = work_items[prior_processed:]

        db.rollback()
    finally:
        db.close()

    if not work_items:
        _finalize_job(job_id, claimed_lease)
        return

    client = get_azure_openai_client(active_config)
    heartbeat = _ReindexHeartbeat(job_id, claimed_lease)
    heartbeat.start()

    last_item_error: str | None = None

    try:
        for item_type, primary_id, recording_id, _expected_chunks in work_items:
            if heartbeat.is_lease_lost():
                logger.warning("Stopping re-index job %s because lease was lost", job_id)
                return

            if should_stop is not None and should_stop():
                logger.info(
                    "Pausing re-index job %s for worker shutdown with committed progress preserved",
                    job_id,
                )
                _release_job_lease(job_id, claimed_lease)
                return

            if yield_on_pending_transcription and has_pending_transcription():
                logger.info(
                    "Yielding re-index job %s for higher-priority pending transcription",
                    job_id,
                )
                _release_job_lease(job_id, claimed_lease)
                return

            config_ok, config_err = _verify_active_job_config(user_id, active_config)
            if not config_ok:
                logger.warning(
                    "Aborting re-index job %s because user AI configuration changed or became invalid mid-job",
                    job_id,
                )
                _mark_job_failed(
                    job_id,
                    claimed_lease,
                    config_err or _CONFIG_CHANGED_MESSAGE,
                )
                return

            item_db = _open_session()
            try:
                if item_type == "note":
                    chunk_count = index_note(
                        item_db,
                        primary_id,
                        user_id,
                        client=client,
                        openai_config=active_config,
                    )
                    tx_id_for_status = None
                else:
                    assert recording_id is not None
                    chunk_count = index_transcript(
                        item_db,
                        recording_id,
                        user_id,
                        client=client,
                        openai_config=active_config,
                    )
                    tx_id_for_status = primary_id
            except _FATAL_REINDEX_ERRORS as exc:
                item_db.rollback()
                handle_runtime_byok_failure(item_db, user_id, exc)
                safe_err = (
                    "AI embedding service is not configured."
                    if isinstance(exc, RuntimeError)
                    else sanitize_indexing_error(exc)
                )
                if item_type == "transcript":
                    try:
                        tx = (
                            item_db.query(Transcription)
                            .filter(Transcription.id == primary_id)
                            .first()
                        )
                        if tx is not None:
                            tx.indexing_status = "failed"
                            tx.indexing_attempts = (tx.indexing_attempts or 0) + 1
                            tx.indexing_error = safe_err[:500]
                            item_db.commit()
                    except Exception:
                        item_db.rollback()

                logger.warning(
                    "Failing re-index job %s immediately on fatal error: %s",
                    job_id,
                    safe_err,
                )
                _mark_job_failed(
                    job_id,
                    claimed_lease,
                    safe_err,
                    failed_during_item=True,
                )
                return
            except Exception as exc:
                item_db.rollback()
                safe_err = sanitize_indexing_error(exc)
                last_item_error = safe_err
                logger.exception(
                    "Re-index item (%s %s) failed for job %s",
                    item_type,
                    primary_id,
                    job_id,
                )
                recorded = _record_item_outcome(
                    job_id,
                    claimed_lease,
                    succeeded=False,
                    chunks_count=0,
                    transcription_id=primary_id if item_type == "transcript" else None,
                    error_message=safe_err,
                )
                if not recorded:
                    return
                continue
            finally:
                item_db.close()

            if heartbeat.is_lease_lost():
                logger.warning("Stopping re-index job %s because lease was lost", job_id)
                return

            recorded = _record_item_outcome(
                job_id,
                claimed_lease,
                succeeded=True,
                chunks_count=chunk_count,
                transcription_id=tx_id_for_status,
            )
            if not recorded:
                return

        if heartbeat.is_lease_lost():
            return

        _finalize_job(
            job_id,
            claimed_lease,
            last_item_error=last_item_error,
        )
    finally:
        heartbeat.stop()
        close_openai_client(client)
