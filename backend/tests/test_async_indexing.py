"""Tests for asynchronous embedding indexing, SKIP LOCKED claims, and lease recovery (ISSUE-07)."""

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import threading

import httpx
from openai import APIStatusError

from app.core.config import settings
from app.core.constants import MAX_RETRIES
from app.core.encryption import encrypt_api_key
from app.models.knowledge_chunk import KnowledgeChunk
from app.models.knowledge_reindex_job import KnowledgeReindexJob
from app.models.note import Note
from app.models.recording import Recording
from app.models.transcript_segment import TranscriptSegment
from app.models.transcription import Transcription
from app.models.user_ai_config import UserAIConfig
from app.services import embedding_service, knowledge_service
from app.services.ai_errors import AIProviderResponseError, AIProviderTimeoutError
from app.services.knowledge_service import collect_user_reindex_plan
from app.worker import reindex_worker, transcription_worker
from app.worker.transcription_worker import (
    _index_completed_transcript,
    _index_note_job,
    claim_next_note_indexing,
    claim_next_transcript_indexing,
    process_pending_item_indexing,
    recover_interrupted_indexing_jobs,
    retry_failed_note_indexing,
    retry_failed_transcript_indexing,
    run_worker,
)


def _create_recording_with_segment(db_session, *, user_id: int, text: str = "Original line"):
    recording = Recording(
        user_id=user_id,
        title="Async Indexing Call",
        file_path="uploads/async_test.wav",
        duration=12.0,
        source="recorded",
    )
    db_session.add(recording)
    db_session.flush()

    tx = Transcription(
        recording_id=recording.id,
        status="completed",
        language="en",
        full_text=text,
        indexing_status="completed",
    )
    db_session.add(tx)
    db_session.flush()

    segment = TranscriptSegment(
        transcription_id=tx.id,
        start_sec=0.0,
        end_sec=4.0,
        text=text,
    )
    db_session.add(segment)
    db_session.commit()
    return recording, tx, segment


def test_crud_writes_return_immediately_without_calling_openai(
    client, ai_unlocked_user, db_session, monkeypatch
):
    """Note CRUD and transcript segment edits persist cleanly even when Azure OpenAI times out."""
    user, headers = ai_unlocked_user

    def _fail_openai(*_args, **_kwargs):
        raise TimeoutError("Azure OpenAI timed out")

    monkeypatch.setattr(embedding_service, "generate_embedding", _fail_openai)
    monkeypatch.setattr(embedding_service, "generate_embeddings_batch", _fail_openai)
    monkeypatch.setattr(knowledge_service, "generate_embedding", _fail_openai)
    monkeypatch.setattr(knowledge_service, "generate_embeddings_batch", _fail_openai)

    create_resp = client.post(
        "/notes/",
        json={"title": "Sprint Plan", "content": "Ship Stage 2 async indexing."},
        headers=headers,
    )
    assert create_resp.status_code == 201
    note_data = create_resp.json()
    assert note_data["indexing_status"] == "pending"

    patch_resp = client.patch(
        f"/notes/{note_data['id']}",
        json={"content": "Updated Stage 2 async indexing content."},
        headers=headers,
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["indexing_status"] == "pending"
    assert patch_resp.json()["content"] == "Updated Stage 2 async indexing content."

    recording, tx, segment = _create_recording_with_segment(
        db_session,
        user_id=user["id"],
        text="Initial spoken transcript.",
    )

    rec_note_resp = client.post(
        f"/recordings/{recording.id}/notes",
        json={"mode": "full"},
        headers=headers,
    )
    assert rec_note_resp.status_code == 201
    assert rec_note_resp.json()["indexing_status"] == "pending"

    seg_resp = client.patch(
        f"/recordings/{recording.id}/transcription/segments/{segment.id}",
        json={"text": "Edited transcript line."},
        headers=headers,
    )
    assert seg_resp.status_code == 200
    assert seg_resp.json()["text"] == "Edited transcript line."

    db_session.refresh(tx)
    assert tx.indexing_status == "pending"
    assert tx.indexing_started_at is None
    assert db_session.query(KnowledgeChunk).count() == 0


def test_unset_provider_skips_auto_queue_until_provider_configured(
    client, authenticated_user, db_session, monkeypatch
):
    """Unset users save notes with indexing_status=None and re-index picks them up once configured."""
    user, headers = authenticated_user

    note_resp = client.post(
        "/notes/",
        json={"title": "Unconfigured User Note", "content": "Saved without AI provider."},
        headers=headers,
    )
    assert note_resp.status_code == 201
    note_id = note_resp.json()["id"]
    assert note_resp.json()["indexing_status"] is None
    assert process_pending_item_indexing() is False

    # User later enables Tavya Default AI -> collect_user_reindex_plan detects the unindexed note.
    monkeypatch.setattr(settings, "AZURE_OPENAI_API_KEY", "test-tavya-default-key")
    monkeypatch.setattr(
        settings,
        "AZURE_OPENAI_ENDPOINT",
        "https://test-tavya-default.openai.azure.com",
    )
    assert client.patch("/settings/ai/mode", json={"mode": "default"}, headers=headers).status_code == 200

    note_items, _tx_items, total_items, _total_chunks = collect_user_reindex_plan(
        db_session,
        user_id=user["id"],
        force=False,
        provider="default",
        model="text-embedding-3-large",
        profile_hash="default-hash",
    )
    assert note_id in [item[0] for item in note_items]
    assert total_items >= 1


def test_concurrent_worker_claims_skip_locked_prevent_duplicate_work(
    db_session, ai_unlocked_user
):
    """Two concurrent worker claims cannot claim the same Note or Transcription."""
    user, _headers = ai_unlocked_user

    note = Note(
        user_id=user["id"],
        title="Concurrent Note",
        content="Only one worker may claim this.",
        indexing_status="pending",
    )
    db_session.add(note)
    recording, tx, _segment = _create_recording_with_segment(db_session, user_id=user["id"])
    tx.indexing_status = "pending"
    db_session.commit()

    barrier = threading.Barrier(2)

    def _claim_note(_idx: int):
        barrier.wait(timeout=5)
        return claim_next_note_indexing()

    with ThreadPoolExecutor(max_workers=2) as pool:
        note_claims = list(pool.map(_claim_note, range(2)))

    claimed_notes = [c for c in note_claims if c is not None]
    assert len(claimed_notes) == 1
    assert claimed_notes[0][0] == note.id

    barrier_tx = threading.Barrier(2)

    def _claim_tx(_idx: int):
        barrier_tx.wait(timeout=5)
        return claim_next_transcript_indexing()

    with ThreadPoolExecutor(max_workers=2) as pool:
        tx_claims = list(pool.map(_claim_tx, range(2)))

    claimed_txs = [c for c in tx_claims if c is not None]
    assert len(claimed_txs) == 1
    assert claimed_txs[0][0] == recording.id


def test_stale_lease_recovery_requeues_and_caps_at_max_retries(db_session, ai_unlocked_user):
    """Crashed 'processing' indexing leases are requeued up to MAX_RETRIES and then marked failed."""
    user, _headers = ai_unlocked_user
    stale_at = datetime.now(timezone.utc) - timedelta(minutes=30)

    note_retry = Note(
        user_id=user["id"],
        title="Recoverable Note",
        content="Interrupted worker.",
        indexing_status="processing",
        indexing_attempts=0,
        indexing_started_at=stale_at,
    )
    note_exhausted = Note(
        user_id=user["id"],
        title="Exhausted Note",
        content="Exceeded retry cap.",
        indexing_status="processing",
        indexing_attempts=MAX_RETRIES,
        indexing_started_at=stale_at,
    )
    rec_retry, tx_retry, _seg1 = _create_recording_with_segment(db_session, user_id=user["id"], text="Seg 1")
    tx_retry.indexing_status = "processing"
    tx_retry.indexing_attempts = 1
    tx_retry.indexing_started_at = stale_at

    rec_exhausted, tx_exhausted, _seg2 = _create_recording_with_segment(db_session, user_id=user["id"], text="Seg 2")
    tx_exhausted.indexing_status = "processing"
    tx_exhausted.indexing_attempts = MAX_RETRIES
    tx_exhausted.indexing_started_at = stale_at

    db_session.add_all([note_retry, note_exhausted])
    db_session.commit()

    recovered = recover_interrupted_indexing_jobs(stale_after_seconds=600)
    assert recovered == 4

    db_session.refresh(note_retry)
    db_session.refresh(note_exhausted)
    db_session.refresh(tx_retry)
    db_session.refresh(tx_exhausted)

    assert note_retry.indexing_status == "pending"
    assert note_retry.indexing_attempts == 1
    assert note_retry.indexing_started_at is None

    assert note_exhausted.indexing_status == "failed"
    assert note_exhausted.indexing_started_at is None

    assert tx_retry.indexing_status == "pending"
    assert tx_retry.indexing_attempts == 2
    assert tx_retry.indexing_started_at is None

    assert tx_exhausted.indexing_status == "failed"
    assert tx_exhausted.indexing_started_at is None


def test_mid_flight_edit_discards_stale_embeddings_and_reindexes_latest(
    client, ai_unlocked_user, db_session, monkeypatch
):
    """Lease fencing discards stale pre-edit embeddings and lets the next pass index latest text."""
    user, headers = ai_unlocked_user
    monkeypatch.setattr(
        embedding_service,
        "generate_embeddings_batch",
        lambda texts, **_kw: [[0.02 if "UPDATED" in t else 0.01] * 3072 for t in texts],
    )
    monkeypatch.setattr(
        knowledge_service,
        "generate_embeddings_batch",
        lambda texts, **_kw: [[0.02 if "UPDATED" in t else 0.01] * 3072 for t in texts],
    )

    create_resp = client.post(
        "/notes/",
        json={"title": "Live Note", "content": "INITIAL v1 content"},
        headers=headers,
    )
    assert create_resp.status_code == 201
    note_id = create_resp.json()["id"]

    claim = claim_next_note_indexing()
    assert claim is not None
    claimed_id, lease_v1 = claim
    assert claimed_id == note_id

    real_prepare_note = knowledge_service._prepare_note_embeddings
    edited_once = False

    def _prepare_note_with_concurrent_edit(db, target_note_id, target_user_id):
        nonlocal edited_once
        result = real_prepare_note(db, target_note_id, target_user_id)
        if not edited_once:
            edited_once = True
            r = client.patch(
                f"/notes/{note_id}",
                json={"content": "UPDATED v2 content"},
                headers=headers,
            )
            assert r.status_code == 200
        return result

    monkeypatch.setattr(knowledge_service, "_prepare_note_embeddings", _prepare_note_with_concurrent_edit)

    # First pass computed INITIAL v1 before concurrent edit -> discards stale chunks!
    _index_note_job(note_id, claimed_lease=lease_v1)

    db_session.expire_all()
    note_row = db_session.query(Note).filter(Note.id == note_id).one()
    assert note_row.indexing_status == "pending"
    assert (
        db_session.query(KnowledgeChunk)
        .filter(KnowledgeChunk.note_id == note_id)
        .count()
    ) == 0

    # Second pass claims fresh pending work and writes UPDATED v2 chunk.
    assert process_pending_item_indexing() is True
    db_session.expire_all()
    note_row = db_session.query(Note).filter(Note.id == note_id).one()
    assert note_row.indexing_status == "completed"
    chunks = db_session.query(KnowledgeChunk).filter(KnowledgeChunk.note_id == note_id).all()
    assert len(chunks) == 1
    assert "UPDATED v2 content" in chunks[0].content

    # Repeat lease-fencing verification for concurrent transcript segment edit.
    rec, tx, seg = _create_recording_with_segment(
        db_session,
        user_id=user["id"],
        text="INITIAL transcript v1",
    )
    tx.indexing_status = "pending"
    db_session.commit()

    tx_claim = claim_next_transcript_indexing()
    assert tx_claim is not None
    claimed_rec_id, tx_lease_v1 = tx_claim
    assert claimed_rec_id == rec.id

    real_prepare_tx = knowledge_service._prepare_transcript_embeddings
    edited_tx_once = False

    def _prepare_tx_with_concurrent_edit(db, target_rec_id, target_user_id):
        nonlocal edited_tx_once
        result = real_prepare_tx(db, target_rec_id, target_user_id)
        if not edited_tx_once:
            edited_tx_once = True
            r = client.patch(
                f"/recordings/{rec.id}/transcription/segments/{seg.id}",
                json={"text": "UPDATED transcript v2"},
                headers=headers,
            )
            assert r.status_code == 200
        return result

    monkeypatch.setattr(knowledge_service, "_prepare_transcript_embeddings", _prepare_tx_with_concurrent_edit)
    _index_completed_transcript(rec.id, claimed_lease=tx_lease_v1)

    db_session.expire_all()
    db_session.refresh(tx)
    assert tx.indexing_status == "pending"
    assert (
        db_session.query(KnowledgeChunk)
        .filter(KnowledgeChunk.transcript_segment_id == seg.id)
        .count()
    ) == 0

    assert process_pending_item_indexing() is True
    db_session.expire_all()
    db_session.refresh(tx)
    assert tx.indexing_status == "completed"
    tx_chunks = (
        db_session.query(KnowledgeChunk)
        .filter(KnowledgeChunk.transcript_segment_id == seg.id)
        .all()
    )
    assert len(tx_chunks) == 1
    assert "UPDATED transcript v2" in tx_chunks[0].content


def test_run_worker_prioritizes_transcriptions_over_item_indexing_and_reindex(
    db_session, ai_unlocked_user, monkeypatch
):
    """Worker executes transcription jobs before item indexing, and item indexing before bulk reindex."""
    user, _headers = ai_unlocked_user
    monkeypatch.setattr(
        embedding_service,
        "generate_embeddings_batch",
        lambda texts, **_kw: [[0.03] * 3072 for _ in texts],
    )
    monkeypatch.setattr(
        knowledge_service,
        "generate_embeddings_batch",
        lambda texts, **_kw: [[0.03] * 3072 for _ in texts],
    )

    rec, tx_pending, _seg = _create_recording_with_segment(db_session, user_id=user["id"])
    tx_pending.status = "pending"
    tx_pending.indexing_status = None

    note_pending = Note(
        user_id=user["id"],
        title="Queued Note",
        content="Should run after transcription and before bulk reindex.",
        indexing_status="pending",
    )
    reindex_job = KnowledgeReindexJob(
        user_id=user["id"],
        target_provider="default",
        target_model="text-embedding-3-large",
        target_profile_hash="hash-123",
        status="pending",
        total_items=1,
    )
    db_session.add_all([note_pending, reindex_job])
    db_session.commit()

    order: list[str] = []

    def _fake_process_tx(tx_id: int):
        order.append(f"tx:{tx_id}")
        s = transcription_worker.SessionLocal()
        try:
            row = s.query(Transcription).filter(Transcription.id == tx_id).one()
            row.status = "completed"
            row.indexing_status = "completed"
            s.commit()
        finally:
            s.close()

    real_index_note = transcription_worker._index_note_job

    def _tracked_index_note(note_id: int, *, claimed_lease=None):
        order.append(f"note:{note_id}")
        real_index_note(note_id, claimed_lease=claimed_lease)

    def _fake_reindex(job_id: int, **_kwargs):
        order.append(f"reindex:{job_id}")
        s = transcription_worker.SessionLocal()
        try:
            row = s.query(KnowledgeReindexJob).filter(KnowledgeReindexJob.id == job_id).one()
            row.status = "completed"
            s.commit()
        finally:
            s.close()

    monkeypatch.setattr(transcription_worker, "recover_interrupted_jobs", lambda: 0)
    monkeypatch.setattr(transcription_worker, "recover_interrupted_indexing_jobs", lambda: 0)
    monkeypatch.setattr(transcription_worker, "retry_failed_transcript_indexing", lambda: 0)
    monkeypatch.setattr(transcription_worker, "retry_failed_note_indexing", lambda: 0)
    monkeypatch.setattr(reindex_worker, "recover_interrupted_reindex_jobs", lambda: 0)
    monkeypatch.setattr(transcription_worker, "process_transcription", _fake_process_tx)
    monkeypatch.setattr(transcription_worker, "_index_note_job", _tracked_index_note)
    monkeypatch.setattr(reindex_worker, "process_reindex_job", _fake_reindex)

    run_worker(max_iterations=3)

    assert order == [
        f"tx:{tx_pending.id}",
        f"note:{note_pending.id}",
        f"reindex:{reindex_job.id}",
    ]


def test_transient_worker_error_preserves_byok_validation_while_auth_error_invalidates(
    db_session, create_authenticated_user, monkeypatch
):
    """Transient 5xx/network failure marks Note failed without revoking BYOK valid status; 401 locks BYOK."""
    user, _headers = create_authenticated_user(email="byok.worker.test@example.com")
    config = UserAIConfig(
        user_id=user["id"],
        selected_provider="custom",
        use_custom_openai=True,
        azure_openai_endpoint="https://worker-byok.openai.azure.com",
        encrypted_api_key=encrypt_api_key("worker-key-1234", user_id=user["id"]),
        api_key_last4="1234",
        chat_deployment="chat-dep",
        embedding_deployment="embed-dep",
        last_test_status="valid",
    )
    note = Note(
        user_id=user["id"],
        title="Worker BYOK Note",
        content="Test transient vs fatal error",
        indexing_status="pending",
    )
    db_session.add_all([config, note])
    db_session.commit()

    def _raise_timeout(*_args, **_kw):
        raise AIProviderTimeoutError("Temporary timeout", source="custom")

    monkeypatch.setattr(embedding_service, "generate_embeddings_batch", _raise_timeout)
    monkeypatch.setattr(knowledge_service, "generate_embeddings_batch", _raise_timeout)
    assert process_pending_item_indexing() is True

    db_session.expire_all()
    db_session.refresh(config)
    db_session.refresh(note)
    assert config.last_test_status == "valid"
    assert note.indexing_status == "failed"

    # Re-queue and simulate fatal HTTP 401 from Azure OpenAI -> BYOK must invalidate.
    note.indexing_status = "pending"
    db_session.commit()

    def _raise_401(*_args, **_kw):
        raise AIProviderResponseError(
            "Your custom Azure OpenAI API key was rejected (HTTP 401).",
            source="custom",
            status_code=401,
        )

    monkeypatch.setattr(embedding_service, "generate_embeddings_batch", _raise_401)
    monkeypatch.setattr(knowledge_service, "generate_embeddings_batch", _raise_401)
    assert process_pending_item_indexing() is True

    db_session.expire_all()
    db_session.refresh(config)
    db_session.refresh(note)
    assert config.last_test_status == "invalid"
    assert note.indexing_status == "failed"


def test_invalidated_byok_skips_retries_preserving_error_and_requeues_once_fixed(
    db_session, create_authenticated_user, monkeypatch
):
    """Invalidated BYOK accounts skip automatic retries until fixed, preserving the actionable error."""
    user_note, _ = create_authenticated_user(email="retry.skip.note@example.com")
    user_tx, _ = create_authenticated_user(email="retry.skip.tx@example.com")

    cfg_note = UserAIConfig(
        user_id=user_note["id"],
        selected_provider="custom",
        use_custom_openai=True,
        azure_openai_endpoint="https://retry-note.openai.azure.com",
        encrypted_api_key=encrypt_api_key("bad-note-1234", user_id=user_note["id"]),
        api_key_last4="1234",
        chat_deployment="chat-dep",
        embedding_deployment="embed-dep",
        last_test_status="valid",
    )
    cfg_tx = UserAIConfig(
        user_id=user_tx["id"],
        selected_provider="custom",
        use_custom_openai=True,
        azure_openai_endpoint="https://retry-tx.openai.azure.com",
        encrypted_api_key=encrypt_api_key("bad-tx-1234", user_id=user_tx["id"]),
        api_key_last4="1234",
        chat_deployment="chat-dep",
        embedding_deployment="embed-dep",
        last_test_status="valid",
    )
    note = Note(
        user_id=user_note["id"],
        title="BYOK Failed Note",
        content="Needs valid BYOK key",
        indexing_status="pending",
    )
    rec, tx, _seg = _create_recording_with_segment(db_session, user_id=user_tx["id"], text="Transcript failing once")
    tx.indexing_status = "pending"
    db_session.add_all([cfg_note, cfg_tx, note])
    db_session.commit()

    def _raise_401(*_args, **_kw):
        raise AIProviderResponseError(
            "Your custom Azure OpenAI API key was rejected (HTTP 401).",
            source="custom",
            status_code=401,
        )

    monkeypatch.setattr(embedding_service, "generate_embeddings_batch", _raise_401)
    monkeypatch.setattr(knowledge_service, "generate_embeddings_batch", _raise_401)

    assert process_pending_item_indexing() is True
    assert process_pending_item_indexing() is True

    db_session.expire_all()
    db_session.refresh(cfg_note)
    db_session.refresh(cfg_tx)
    db_session.refresh(note)
    db_session.refresh(tx)
    assert cfg_note.last_test_status == "invalid"
    assert cfg_tx.last_test_status == "invalid"
    assert note.indexing_status == "failed"
    assert tx.indexing_status == "failed"
    assert "HTTP 401" in (note.indexing_error or "")
    assert "HTTP 401" in (tx.indexing_error or "")
    assert note.indexing_attempts == 1
    assert tx.indexing_attempts == 1

    # Periodic retries must skip invalidated BYOK accounts cleanly without incrementing attempts or clobbering errors.
    assert retry_failed_note_indexing() == 0
    assert retry_failed_transcript_indexing() == 0
    db_session.expire_all()
    db_session.refresh(note)
    db_session.refresh(tx)
    assert note.indexing_attempts == 1
    assert tx.indexing_attempts == 1
    assert "HTTP 401" in (note.indexing_error or "")
    assert "HTTP 401" in (tx.indexing_error or "")

    # Once users fix and verify BYOK, both failed items are automatically retried cleanly.
    cfg_note.encrypted_api_key = encrypt_api_key("good-note-5678", user_id=user_note["id"])
    cfg_note.last_test_status = "valid"
    cfg_tx.encrypted_api_key = encrypt_api_key("good-tx-5678", user_id=user_tx["id"])
    cfg_tx.last_test_status = "valid"
    db_session.commit()

    monkeypatch.setattr(
        embedding_service,
        "generate_embeddings_batch",
        lambda texts, **_kw: [[0.04] * 3072 for _ in texts],
    )
    monkeypatch.setattr(
        knowledge_service,
        "generate_embeddings_batch",
        lambda texts, **_kw: [[0.04] * 3072 for _ in texts],
    )

    assert retry_failed_note_indexing() == 1
    assert retry_failed_transcript_indexing() == 1
    db_session.expire_all()
    db_session.refresh(note)
    db_session.refresh(tx)
    assert note.indexing_status == "completed"
    assert tx.indexing_status == "completed"
    assert note.indexing_error is None
    assert tx.indexing_error is None


def test_item_indexing_fairness_prevents_continuous_notes_from_starving_transcripts(
    db_session, ai_unlocked_user, monkeypatch
):
    """Alternating fairness ensures pending transcript indexing makes progress even with multiple pending notes."""
    user, _headers = ai_unlocked_user
    monkeypatch.setattr(
        embedding_service,
        "generate_embeddings_batch",
        lambda texts, **_kw: [[0.05] * 3072 for _ in texts],
    )
    monkeypatch.setattr(
        knowledge_service,
        "generate_embeddings_batch",
        lambda texts, **_kw: [[0.05] * 3072 for _ in texts],
    )

    notes = [
        Note(
            user_id=user["id"],
            title=f"Fairness Note {idx}",
            content=f"Note content {idx}",
            indexing_status="pending",
        )
        for idx in range(3)
    ]
    rec, tx, _seg = _create_recording_with_segment(db_session, user_id=user["id"], text="Transcript waiting in queue")
    tx.indexing_status = "pending"
    db_session.add_all(notes)
    db_session.commit()

    # Regardless of starting turn parity, 2 worker steps must process at least one from each queue.
    assert process_pending_item_indexing() is True
    assert process_pending_item_indexing() is True

    db_session.expire_all()
    db_session.refresh(tx)
    completed_notes = sum(
        1
        for n in db_session.query(Note).filter(Note.user_id == user["id"]).all()
        if n.indexing_status == "completed"
    )
    assert tx.indexing_status == "completed"
    assert completed_notes == 1


def test_manual_reindex_clears_indexing_started_at_on_failure_and_success(
    client, ai_unlocked_user, db_session, monkeypatch
):
    """Manual transcription reindex clears any stale indexing_started_at lease on both error and success."""
    user, headers = ai_unlocked_user
    rec, tx, _seg = _create_recording_with_segment(db_session, user_id=user["id"], text="Manual reindex segment")
    tx.indexing_started_at = datetime.now(timezone.utc)
    db_session.commit()

    def _fail_reindex(*_args, **_kw):
        raise AIProviderTimeoutError("Timeout", source="default")

    monkeypatch.setattr(embedding_service, "generate_embeddings_batch", _fail_reindex)
    monkeypatch.setattr(knowledge_service, "generate_embeddings_batch", _fail_reindex)

    fail_resp = client.post(f"/recordings/{rec.id}/transcription/reindex", headers=headers)
    assert fail_resp.status_code == 504
    db_session.expire_all()
    db_session.refresh(tx)
    assert tx.indexing_status == "failed"
    assert tx.indexing_started_at is None

    tx.indexing_started_at = datetime.now(timezone.utc)
    db_session.commit()

    monkeypatch.setattr(
        embedding_service,
        "generate_embeddings_batch",
        lambda texts, **_kw: [[0.06] * 3072 for _ in texts],
    )
    monkeypatch.setattr(
        knowledge_service,
        "generate_embeddings_batch",
        lambda texts, **_kw: [[0.06] * 3072 for _ in texts],
    )

    ok_resp = client.post(f"/recordings/{rec.id}/transcription/reindex", headers=headers)
    assert ok_resp.status_code == 200
    db_session.expire_all()
    db_session.refresh(tx)
    assert tx.indexing_status == "completed"
    assert tx.indexing_started_at is None
