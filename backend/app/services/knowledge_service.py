from datetime import datetime, timezone
import logging

from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.encryption import EncryptionConfigError
from app.models.knowledge_chunk import KnowledgeChunk
from app.models.knowledge_reindex_job import KnowledgeReindexJob
from app.models.note import Note
from app.models.recording import Recording
from app.models.transcript_segment import TranscriptSegment
from app.models.transcription import Transcription
from app.services.ai_config_service import (
    resolve_custom_openai_config_if_enabled,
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
    resolve_embedding_metadata,
    use_openai_config,
)

_UNSET_CONFIG = object()
from app.services.embedding_service import (
    generate_embedding,
    generate_embeddings_batch,
)

logger = logging.getLogger(__name__)


CHUNK_SIZE = 1000
CHUNK_OVERLAP = 150


def is_chunk_compatible_with_profile(
    chunk: KnowledgeChunk,
    *,
    provider: str,
    embedding_model: str,
    embedding_profile_hash: str,
) -> bool:
    """Return True when a stored chunk was created by the active embedding profile."""
    if provider == "default":
        return chunk.embedding_provider == "default" and (
            chunk.embedding_profile_hash == embedding_profile_hash
            or (
                chunk.embedding_profile_hash is None
                and (
                    chunk.embedding_model is None
                    or chunk.embedding_model == embedding_model
                )
            )
        )
    return (
        chunk.embedding_provider == "custom"
        and chunk.embedding_profile_hash == embedding_profile_hash
    )


def count_outdated_chunks_for_user(
    db: Session,
    *,
    user_id: int,
    openai_config: ResolvedAzureOpenAIConfig | None = None,
) -> int:
    """Count chunks belonging to user_id whose embedding profile differs from active config."""
    provider, model, profile_hash = resolve_embedding_metadata(openai_config)
    total_chunks = (
        db.query(func.count(KnowledgeChunk.id))
        .filter(KnowledgeChunk.user_id == user_id)
        .scalar()
    ) or 0
    if total_chunks == 0:
        return 0

    if provider == "default":
        matching = (
            db.query(func.count(KnowledgeChunk.id))
            .filter(
                KnowledgeChunk.user_id == user_id,
                KnowledgeChunk.embedding_provider == "default",
                (
                    (KnowledgeChunk.embedding_profile_hash == profile_hash)
                    | (
                        KnowledgeChunk.embedding_profile_hash.is_(None)
                        & (
                            KnowledgeChunk.embedding_model.is_(None)
                            | (KnowledgeChunk.embedding_model == model)
                        )
                    )
                ),
            )
            .scalar()
        ) or 0
    else:
        matching = (
            db.query(func.count(KnowledgeChunk.id))
            .filter(
                KnowledgeChunk.user_id == user_id,
                KnowledgeChunk.embedding_provider == "custom",
                KnowledgeChunk.embedding_profile_hash == profile_hash,
            )
            .scalar()
        ) or 0

    return max(0, total_chunks - matching)


def split_text(
    text: str,
    chunk_size: int = CHUNK_SIZE,
    overlap: int = CHUNK_OVERLAP,
) -> list[str]:
    """Split text into overlapping chunks."""

    text = text.strip()

    if not text:
        return []

    if chunk_size <= 0:
        raise ValueError("Chunk size must be positive.")

    if overlap < 0 or overlap >= chunk_size:
        raise ValueError("Overlap must be smaller than chunk size.")

    chunks = []
    start = 0

    while start < len(text):
        end = min(start + chunk_size, len(text))

        # Prefer ending at a word boundary.
        if end < len(text):
            boundary = text.rfind(" ", start, end)

            if boundary > start:
                end = boundary

        chunk = text[start:end].strip()

        if chunk:
            chunks.append(chunk)

        if end >= len(text):
            break

        start = max(end - overlap, start + 1)

    return chunks


def _resolve_indexing_profile(
    db: Session,
    *,
    user_id: int,
    openai_config: ResolvedAzureOpenAIConfig | None | object = _UNSET_CONFIG,
) -> tuple[ResolvedAzureOpenAIConfig | None, str, str, str]:
    """Resolve effective BYOK/default OpenAI config and embedding metadata."""
    if openai_config is _UNSET_CONFIG:
        effective_config = resolve_custom_openai_config_if_enabled(db, user_id)
    else:
        resolved_cfg = (
            openai_config
            if isinstance(openai_config, ResolvedAzureOpenAIConfig)
            else None
        )
        effective_config = (
            resolved_cfg
            if resolved_cfg is not None and resolved_cfg.source == "custom"
            else None
        )
    provider, model, profile_hash = resolve_embedding_metadata(effective_config)
    return effective_config, provider, model, profile_hash


def _prepare_note_embeddings(
    db: Session,
    note_id: int,
    user_id: int,
    *,
    client=None,
    openai_config: ResolvedAzureOpenAIConfig | None | object = _UNSET_CONFIG,
) -> tuple[list[str], list[list[float]], str, str, str]:
    """Split note text, close DB txn, and generate embeddings via Azure OpenAI."""
    note = db.scalar(
        select(Note).where(
            Note.id == note_id,
            Note.user_id == user_id,
        )
    )

    if note is None:
        raise ValueError("Note not found.")

    text = f"Title: {note.title}\n\n{note.content}".strip()
    chunks = split_text(text)
    effective_config, provider, model, profile_hash = _resolve_indexing_profile(
        db,
        user_id=user_id,
        openai_config=openai_config,
    )

    # Close read-only transaction before external Azure OpenAI calls.
    db.rollback()

    with use_openai_config(effective_config):
        embeddings = generate_embeddings_batch(
            chunks,
            openai_config=effective_config,
            client=client,
        )

    return chunks, embeddings, provider, model, profile_hash


def _write_note_chunks(
    db: Session,
    note_id: int,
    user_id: int,
    chunks: list[str],
    embeddings: list[list[float]],
    provider: str,
    model: str,
    profile_hash: str,
) -> int:
    """Replace stored KnowledgeChunk rows for a note within the caller's transaction."""
    db.execute(
        delete(KnowledgeChunk).where(
            KnowledgeChunk.note_id == note_id,
            KnowledgeChunk.user_id == user_id,
        )
    )

    for index, (chunk, embedding) in enumerate(zip(chunks, embeddings)):
        db.add(
            KnowledgeChunk(
                user_id=user_id,
                note_id=note_id,
                transcript_segment_id=None,
                chunk_index=index,
                content=chunk,
                embedding=embedding,
                embedding_provider=provider,
                embedding_model=model,
                embedding_profile_hash=profile_hash,
            )
        )

    return len(chunks)


def index_note(
    db: Session,
    note_id: int,
    user_id: int,
    *,
    client=None,
    openai_config: ResolvedAzureOpenAIConfig | None | object = _UNSET_CONFIG,
) -> int:
    """
    Generate and store embeddings for a user's note without holding a database
    transaction open during Azure OpenAI API calls.
    """
    chunks, embeddings, provider, model, profile_hash = _prepare_note_embeddings(
        db,
        note_id,
        user_id,
        client=client,
        openai_config=openai_config,
    )

    try:
        count = _write_note_chunks(
            db,
            note_id,
            user_id,
            chunks,
            embeddings,
            provider,
            model,
            profile_hash,
        )
        db.commit()
        return count

    except Exception:
        db.rollback()
        raise


def _prepare_transcript_embeddings(
    db: Session,
    recording_id: int,
    user_id: int,
    *,
    client=None,
    openai_config: ResolvedAzureOpenAIConfig | None | object = _UNSET_CONFIG,
) -> tuple[list[tuple[int, int, str]], list[int], list[list[float]], str, str, str]:
    """Load completed segments, close DB txn, and generate embeddings via Azure OpenAI."""
    recording = db.scalar(
        select(Recording).where(
            Recording.id == recording_id,
            Recording.user_id == user_id,
        )
    )

    if recording is None:
        raise ValueError("Recording not found.")

    transcription = db.scalar(
        select(Transcription).where(
            Transcription.recording_id == recording_id,
        )
    )

    if transcription is None:
        raise ValueError("Transcription not found.")

    if transcription.status != "completed":
        raise ValueError("Transcription is not completed.")

    segments = db.scalars(
        select(TranscriptSegment)
        .where(
            TranscriptSegment.transcription_id == transcription.id
        )
        .order_by(TranscriptSegment.start_sec)
    ).all()

    prepared_chunks = []

    for segment in segments:
        chunks = split_text(segment.text)

        for index, chunk in enumerate(chunks):
            prepared_chunks.append(
                (segment.id, index, chunk)
            )

    segment_ids = [segment.id for segment in segments]
    effective_config, provider, model, profile_hash = _resolve_indexing_profile(
        db,
        user_id=user_id,
        openai_config=openai_config,
    )

    # Close read-only transaction before external Azure OpenAI calls.
    db.rollback()

    with use_openai_config(effective_config):
        embeddings = generate_embeddings_batch(
            [chunk for _, _, chunk in prepared_chunks],
            openai_config=effective_config,
            client=client,
        )

    return prepared_chunks, segment_ids, embeddings, provider, model, profile_hash


def _write_transcript_chunks(
    db: Session,
    user_id: int,
    segment_ids: list[int],
    prepared_chunks: list[tuple[int, int, str]],
    embeddings: list[list[float]],
    provider: str,
    model: str,
    profile_hash: str,
) -> int:
    """Replace stored KnowledgeChunk rows for a transcript within the caller's transaction."""
    if segment_ids:
        db.execute(
            delete(KnowledgeChunk).where(
                KnowledgeChunk.user_id == user_id,
                KnowledgeChunk.transcript_segment_id.in_(segment_ids),
            )
        )

    for (segment_id, index, chunk), embedding in zip(
        prepared_chunks,
        embeddings,
    ):
        db.add(
            KnowledgeChunk(
                user_id=user_id,
                note_id=None,
                transcript_segment_id=segment_id,
                chunk_index=index,
                content=chunk,
                embedding=embedding,
                embedding_provider=provider,
                embedding_model=model,
                embedding_profile_hash=profile_hash,
            )
        )

    return len(prepared_chunks)


def index_transcript(
    db: Session,
    recording_id: int,
    user_id: int,
    *,
    client=None,
    openai_config: ResolvedAzureOpenAIConfig | None | object = _UNSET_CONFIG,
) -> int:
    """
    Generate and store embeddings for a recording's transcript without holding a
    database transaction open during Azure OpenAI API calls.
    """
    (
        prepared_chunks,
        segment_ids,
        embeddings,
        provider,
        model,
        profile_hash,
    ) = _prepare_transcript_embeddings(
        db,
        recording_id,
        user_id,
        client=client,
        openai_config=openai_config,
    )

    try:
        count = _write_transcript_chunks(
            db,
            user_id,
            segment_ids,
            prepared_chunks,
            embeddings,
            provider,
            model,
            profile_hash,
        )
        db.commit()
        return count

    except Exception:
        db.rollback()
        raise



def semantic_search(
    db: Session,
    query: str,
    user_id: int,
    limit: int = 10,
) -> list[dict]:
    """Find semantically similar knowledge chunks for one user."""

    query = query.strip()

    if not query:
        raise ValueError("Search query cannot be empty.")

    if limit < 1 or limit > 50:
        raise ValueError("Limit must be between 1 and 50.")

    custom_config = resolve_custom_openai_config_if_enabled(db, user_id)
    provider, model, profile_hash = resolve_embedding_metadata(custom_config)
    db.rollback()

    with use_openai_config(custom_config):
        query_embedding = generate_embedding(query)

    distance = KnowledgeChunk.embedding.cosine_distance(
        query_embedding
    )

    rows = (
        db.query(
            KnowledgeChunk,
            Note.id.label("matched_note_id"),
            Recording.id.label("matched_recording_id"),
            Recording.title.label("recording_title"),
            TranscriptSegment.start_sec.label("start_sec"),
            TranscriptSegment.end_sec.label("end_sec"),
            distance.label("distance"),
        )
        .outerjoin(
            Note,
            KnowledgeChunk.note_id == Note.id,
        )
        .outerjoin(
            TranscriptSegment,
            KnowledgeChunk.transcript_segment_id
            == TranscriptSegment.id,
        )
        .outerjoin(
            Transcription,
            TranscriptSegment.transcription_id
            == Transcription.id,
        )
        .outerjoin(
            Recording,
            Transcription.recording_id == Recording.id,
        )
        .filter(
            KnowledgeChunk.user_id == user_id,
        )
        .order_by(distance.asc())
        .limit(limit)
        .all()
    )

    results = []

    for row in rows:
        chunk = row[0]
        similarity = max(0.0, min(1.0, 1.0 - float(row.distance)))

        results.append({
            "chunk_id": chunk.id,
            "content": chunk.content,
            "source_type": (
                "note" if chunk.note_id is not None else "transcript"
            ),
            "note_id": row.matched_note_id,
            "recording_id": row.matched_recording_id,
            "recording_title": row.recording_title,
            "start_sec": row.start_sec,
            "end_sec": row.end_sec,
            "similarity": round(similarity, 4),
            "embedding_compatible": is_chunk_compatible_with_profile(
                chunk,
                provider=provider,
                embedding_model=model,
                embedding_profile_hash=profile_hash,
            ),
            "embedding_provider": chunk.embedding_provider,
            "embedding_model": chunk.embedding_model,
        })

    return results


def collect_user_reindex_plan(
    db: Session,
    *,
    user_id: int,
    force: bool,
    provider: str,
    model: str,
    profile_hash: str,
) -> tuple[list[tuple[int, int]], list[tuple[int, int, int]], int, int]:
    """
    Identify notes and completed transcripts needing re-indexing for user_id.

    Returns:
        (note_items, transcript_items, total_items, total_chunks)
        where note_items = [(note_id, chunk_count)]
        and transcript_items = [(transcription_id, recording_id, chunk_count)].
    """
    notes = (
        db.query(Note)
        .filter(Note.user_id == user_id)
        .order_by(Note.id.asc())
        .all()
    )
    completed_transcriptions = (
        db.query(Transcription)
        .join(Recording, Transcription.recording_id == Recording.id)
        .filter(
            Recording.user_id == user_id,
            Transcription.status == "completed",
        )
        .order_by(Transcription.id.asc())
        .all()
    )

    note_items: list[tuple[int, int]] = []
    transcript_items: list[tuple[int, int, int]] = []

    for note in notes:
        text = f"Title: {note.title}\n\n{note.content}".strip()
        chunks = split_text(text)
        if not chunks:
            continue

        if not force:
            existing_chunks = (
                db.query(KnowledgeChunk)
                .filter(
                    KnowledgeChunk.user_id == user_id,
                    KnowledgeChunk.note_id == note.id,
                )
                .all()
            )
            if existing_chunks and all(
                is_chunk_compatible_with_profile(
                    chunk,
                    provider=provider,
                    embedding_model=model,
                    embedding_profile_hash=profile_hash,
                )
                for chunk in existing_chunks
            ):
                continue

        note_items.append((note.id, len(chunks)))

    for tx in completed_transcriptions:
        segments = (
            db.query(TranscriptSegment)
            .filter(TranscriptSegment.transcription_id == tx.id)
            .order_by(TranscriptSegment.start_sec)
            .all()
        )
        chunk_count = sum(len(split_text(seg.text)) for seg in segments)
        if chunk_count == 0:
            continue

        segment_ids = [seg.id for seg in segments]
        if not force and tx.indexing_status != "failed":
            existing_chunks = (
                db.query(KnowledgeChunk)
                .filter(
                    KnowledgeChunk.user_id == user_id,
                    KnowledgeChunk.transcript_segment_id.in_(segment_ids),
                )
                .all()
            )
            if existing_chunks and all(
                is_chunk_compatible_with_profile(
                    chunk,
                    provider=provider,
                    embedding_model=model,
                    embedding_profile_hash=profile_hash,
                )
                for chunk in existing_chunks
            ):
                continue

        transcript_items.append((tx.id, tx.recording_id, chunk_count))

    total_items = len(note_items) + len(transcript_items)
    total_chunks = sum(c for _, c in note_items) + sum(c for _, _, c in transcript_items)
    return note_items, transcript_items, total_items, total_chunks


def serialize_reindex_job(job: KnowledgeReindexJob) -> dict:
    """Convert a KnowledgeReindexJob ORM instance to API payload shape."""
    if job.total_items > 0:
        progress_percent = min(
            100,
            int((job.processed_items / job.total_items) * 100),
        )
    elif job.status == "completed":
        progress_percent = 100
    else:
        progress_percent = 0

    return {
        "id": job.id,
        "status": job.status,
        "force": job.force,
        "target_provider": job.target_provider,
        "target_model": job.target_model,
        "total_items": job.total_items,
        "processed_items": job.processed_items,
        "succeeded_items": job.succeeded_items,
        "failed_items": job.failed_items,
        "total_chunks": job.total_chunks,
        "processed_chunks": job.processed_chunks,
        "progress_percent": progress_percent,
        "error_message": job.error_message,
        "retry_count": job.retry_count,
        "created_at": job.created_at,
        "processing_started_at": job.processing_started_at,
        "completed_at": job.completed_at,
    }


def enqueue_user_reindex_job(
    db: Session,
    *,
    user_id: int,
    force: bool = False,
) -> dict:
    """
    Queue an asynchronous knowledge re-index job for user_id, preventing
    concurrent active jobs for the same user.
    """
    active_config = resolve_user_openai_config(db, user_id)
    provider, model, profile_hash = resolve_embedding_metadata(active_config)

    existing_active = (
        db.query(KnowledgeReindexJob)
        .filter(
            KnowledgeReindexJob.user_id == user_id,
            KnowledgeReindexJob.status.in_(("pending", "processing")),
        )
        .order_by(KnowledgeReindexJob.id.desc())
        .first()
    )
    if existing_active is not None:
        return serialize_reindex_job(existing_active)

    _, _, total_items, total_chunks = collect_user_reindex_plan(
        db,
        user_id=user_id,
        force=force,
        provider=provider,
        model=model,
        profile_hash=profile_hash,
    )

    if total_items == 0:
        completed_job = KnowledgeReindexJob(
            user_id=user_id,
            status="completed",
            force=force,
            target_provider=provider,
            target_model=model,
            target_profile_hash=profile_hash,
            total_items=0,
            processed_items=0,
            succeeded_items=0,
            failed_items=0,
            total_chunks=0,
            processed_chunks=0,
            completed_at=datetime.now(timezone.utc),
        )
        db.add(completed_job)
        db.commit()
        db.refresh(completed_job)
        return serialize_reindex_job(completed_job)

    new_job = KnowledgeReindexJob(
        user_id=user_id,
        status="pending",
        force=force,
        target_provider=provider,
        target_model=model,
        target_profile_hash=profile_hash,
        total_items=total_items,
        total_chunks=total_chunks,
    )
    db.add(new_job)
    try:
        db.commit()
        db.refresh(new_job)
        return serialize_reindex_job(new_job)
    except IntegrityError:
        db.rollback()
        winning_active = (
            db.query(KnowledgeReindexJob)
            .filter(
                KnowledgeReindexJob.user_id == user_id,
                KnowledgeReindexJob.status.in_(("pending", "processing")),
            )
            .order_by(KnowledgeReindexJob.id.desc())
            .first()
        )
        if winning_active is not None:
            return serialize_reindex_job(winning_active)
        raise


def get_latest_reindex_job(db: Session, *, user_id: int) -> dict | None:
    """Return the most recent re-index job for user_id, if any."""
    job = (
        db.query(KnowledgeReindexJob)
        .filter(KnowledgeReindexJob.user_id == user_id)
        .order_by(KnowledgeReindexJob.created_at.desc(), KnowledgeReindexJob.id.desc())
        .first()
    )
    if job is None:
        return None
    return serialize_reindex_job(job)


def reindex_user_knowledge(
    db: Session,
    *,
    user_id: int,
    force: bool = False,
) -> dict:
    """
    Re-index a user's notes and completed transcripts synchronously using batched
    embeddings and a single reused client (preserving prior chunks on failure).
    """
    active_config = resolve_user_openai_config(db, user_id)
    provider, model, profile_hash = resolve_embedding_metadata(active_config)

    note_items, transcript_items, total_items, _ = collect_user_reindex_plan(
        db,
        user_id=user_id,
        force=force,
        provider=provider,
        model=model,
        profile_hash=profile_hash,
    )

    notes_reindexed = 0
    notes_failed = 0
    transcripts_reindexed = 0
    transcripts_failed = 0

    shared_client = (
        get_azure_openai_client(active_config)
        if total_items > 0
        else None
    )

    try:
        for note_id, _ in note_items:
            try:
                index_note(db, note_id, user_id, client=shared_client)
                notes_reindexed += 1
            except (UserAIConfigError, EncryptionConfigError, AIProviderResponseError) as exc:
                db.rollback()
                notes_failed += 1
                raise UserAIConfigError(sanitize_indexing_error(exc)) from exc
            except Exception:
                db.rollback()
                notes_failed += 1
                logger.exception(
                    "Re-indexing failed for note_id=%s user_id=%s",
                    note_id,
                    user_id,
                )

        for tx_id, recording_id, _ in transcript_items:
            try:
                index_transcript(db, recording_id, user_id, client=shared_client)
                refreshed_tx = (
                    db.query(Transcription)
                    .filter(Transcription.id == tx_id)
                    .first()
                )
                if refreshed_tx is not None:
                    refreshed_tx.indexing_status = "completed"
                    refreshed_tx.indexing_error = None
                    refreshed_tx.indexing_attempts = (
                        refreshed_tx.indexing_attempts or 0
                    ) + 1
                    refreshed_tx.indexed_at = datetime.now(timezone.utc)
                    db.commit()
                transcripts_reindexed += 1
            except (UserAIConfigError, EncryptionConfigError, AIProviderResponseError) as exc:
                db.rollback()
                failed_tx = (
                    db.query(Transcription)
                    .filter(Transcription.id == tx_id)
                    .first()
                )
                if failed_tx is not None:
                    failed_tx.indexing_status = "failed"
                    failed_tx.indexing_error = sanitize_indexing_error(exc)
                    failed_tx.indexing_attempts = (
                        failed_tx.indexing_attempts or 0
                    ) + 1
                    db.commit()
                raise UserAIConfigError(sanitize_indexing_error(exc)) from exc
            except Exception as exc:
                db.rollback()
                transcripts_failed += 1
                logger.exception(
                    "Re-indexing failed for recording_id=%s user_id=%s",
                    recording_id,
                    user_id,
                )
                failed_tx = (
                    db.query(Transcription)
                    .filter(Transcription.id == tx_id)
                    .first()
                )
                if failed_tx is not None:
                    failed_tx.indexing_status = "failed"
                    failed_tx.indexing_error = sanitize_indexing_error(exc)
                    failed_tx.indexing_attempts = (
                        failed_tx.indexing_attempts or 0
                    ) + 1
                    db.commit()
    finally:
        close_openai_client(shared_client)

    outdated_remaining = count_outdated_chunks_for_user(
        db,
        user_id=user_id,
        openai_config=active_config,
    )

    total_failed = notes_failed + transcripts_failed
    if total_failed > 0:
        message = (
            f"Re-indexed {notes_reindexed} note(s) and {transcripts_reindexed} transcript(s); "
            f"{total_failed} item(s) failed using your {active_config.source} configuration."
        )
    else:
        message = (
            f"Re-indexed {notes_reindexed} note(s) and {transcripts_reindexed} transcript(s) "
            f"successfully."
        )

    return {
        "notes_total": len(note_items),
        "notes_reindexed": notes_reindexed,
        "notes_failed": notes_failed,
        "transcripts_total": len(transcript_items),
        "transcripts_reindexed": transcripts_reindexed,
        "transcripts_failed": transcripts_failed,
        "outdated_chunks_remaining": outdated_remaining,
        "message": message,
    }
