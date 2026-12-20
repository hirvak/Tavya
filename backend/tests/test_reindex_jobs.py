"""Tests for batched embeddings, retry/backoff, background re-index worker, and status API."""

from datetime import datetime, timedelta, timezone
import socket
from types import SimpleNamespace

import httpx
from openai import APIStatusError, RateLimitError
import pytest
from sqlalchemy.exc import IntegrityError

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
from app.services import azure_openai_service, embedding_service, knowledge_service
from app.services.ai_errors import (
    AIProviderResponseError,
    AIProviderUnavailableError,
    UserAIConfigError,
)
from app.worker import reindex_worker, transcription_worker

_REAL_GETADDRINFO = socket.getaddrinfo


def _fake_public_getaddrinfo(host, port, *args, **kwargs):
    if isinstance(host, str) and (host.endswith(".azure.com") or host.endswith(".azure.us")):
        return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("20.62.128.10", 443))]
    return _REAL_GETADDRINFO(host, port, *args, **kwargs)


def _status_error(
    status_code: int,
    *,
    headers: dict[str, str] | None = None,
    rate_limit: bool = False,
):
    request = httpx.Request("POST", "https://fake.openai.azure.com/openai/v1/embeddings")
    response = httpx.Response(status_code=status_code, headers=headers or {}, request=request)
    if rate_limit:
        return RateLimitError(message=f"HTTP {status_code}", response=response, body=None)
    return APIStatusError(message=f"HTTP {status_code}", response=response, body=None)


def _seed_user_byok(
    db_session,
    *,
    user_id: int,
    endpoint: str = "https://user-byok.openai.azure.com",
    api_key: str = "user-byok-key-1234",
    chat_deployment: str = "user-chat",
    embedding_deployment: str = "user-embed-large",
) -> UserAIConfig:
    row = UserAIConfig(
        user_id=user_id,
        selected_provider="custom",
        use_custom_openai=True,
        azure_openai_endpoint=endpoint,
        encrypted_api_key=encrypt_api_key(api_key, user_id=user_id),
        api_key_last4=api_key[-4:],
        chat_deployment=chat_deployment,
        embedding_deployment=embedding_deployment,
        last_test_status="valid",
    )
    db_session.add(row)
    db_session.commit()
    db_session.refresh(row)
    return row


def _seed_completed_recording(
    db_session,
    *,
    user_id: int,
    title: str = "Weekly Review",
    segment_text: str = "Review goals and metrics for this week.",
) -> tuple[Recording, Transcription, TranscriptSegment]:
    rec = Recording(
        user_id=user_id,
        title=title,
        file_path=f"/virtual/test/{user_id}/weekly.wav",
        duration=12.0,
        source="uploaded",
        created_at=datetime.now(timezone.utc),
    )
    db_session.add(rec)
    db_session.flush()

    tx = Transcription(
        recording_id=rec.id,
        status="completed",
        language="en-IN",
        full_text=segment_text,
        completed_at=datetime.now(timezone.utc),
    )
    db_session.add(tx)
    db_session.flush()

    seg = TranscriptSegment(
        transcription_id=tx.id,
        start_sec=0.0,
        end_sec=4.0,
        text=segment_text,
    )
    db_session.add(seg)
    db_session.commit()
    db_session.refresh(rec)
    db_session.refresh(tx)
    db_session.refresh(seg)
    return rec, tx, seg


# ---------------------------------------------------------------------------
# Part A: Batched embeddings, client reuse, validation, retries, transactions
# ---------------------------------------------------------------------------


def test_iter_embedding_batches_respects_count_and_char_limits():
    items = ["a" * 50, "b" * 50, "c" * 50, "d" * 10, "e" * 10]
    batches = list(
        embedding_service.iter_embedding_batches(
            items,
            max_batch_size=3,
            max_batch_chars=110,
        )
    )
    assert batches == [
        ["a" * 50, "b" * 50],
        ["c" * 50, "d" * 10, "e" * 10],
    ]


def test_generate_embeddings_batch_reuses_client_and_reorders_indices(monkeypatch):
    client_creations = 0
    closed_count = 0
    calls: list[list[str]] = []

    class _FakeEmbeddings:
        def create(self, *, model, input):
            batch_list = [input] if isinstance(input, str) else list(input)
            calls.append(batch_list)
            # Return items in reverse order to verify index alignment
            data = [
                SimpleNamespace(index=idx, embedding=[float(idx + 1)] * 3072)
                for idx in reversed(range(len(batch_list)))
            ]
            return SimpleNamespace(data=data)

    class _FakeClient:
        def __init__(self):
            self.embeddings = _FakeEmbeddings()

        def close(self):
            nonlocal closed_count
            closed_count += 1

    def _fake_get_client(openai_config=None):
        nonlocal client_creations
        client_creations += 1
        return _FakeClient()

    monkeypatch.setattr(embedding_service, "get_azure_openai_client", _fake_get_client)

    # Own-client mode: creates ONE client across multiple batches and closes it
    vectors = embedding_service.generate_embeddings_batch(
        ["first", "second", "third", "fourth"],
        max_batch_size=2,
        max_batch_chars=1000,
    )
    assert client_creations == 1
    assert closed_count == 1
    assert calls == [["first", "second"], ["third", "fourth"]]
    assert [v[0] for v in vectors] == [1.0, 2.0, 1.0, 2.0]

    # Caller-provided client mode: never creates or closes caller's client
    caller_client = _FakeClient()
    vectors_reused = embedding_service.generate_embeddings_batch(
        ["x", "y"],
        client=caller_client,
    )
    assert client_creations == 1
    assert closed_count == 1
    assert len(vectors_reused) == 2


def test_generate_embeddings_batch_validates_dimensions_and_count():
    custom_cfg = azure_openai_service.ResolvedAzureOpenAIConfig(
        source="custom",
        endpoint="https://fake.openai.azure.com",
        api_key="fake-key",
        chat_deployment="chat",
        embedding_deployment="embed",
        timeout_seconds=30.0,
        embedding_profile_hash="hash-1",
    )

    class _BadDimClient:
        embeddings = SimpleNamespace(
            create=lambda **kwargs: SimpleNamespace(
                data=[SimpleNamespace(index=0, embedding=[0.1] * 1536)]
            )
        )

    with pytest.raises(UserAIConfigError, match="dimensions"):
        embedding_service.generate_embeddings_batch(
            ["hello"],
            openai_config=custom_cfg,
            client=_BadDimClient(),
        )

    class _BadCountClient:
        embeddings = SimpleNamespace(
            create=lambda **kwargs: SimpleNamespace(
                data=[SimpleNamespace(index=0, embedding=[0.1] * 3072)]
            )
        )

    with pytest.raises(AIProviderResponseError, match="Expected 2"):
        embedding_service.generate_embeddings_batch(
            ["one", "two"],
            openai_config=custom_cfg,
            client=_BadCountClient(),
        )


def test_generate_embeddings_batch_retries_with_retry_after_and_fails_fast_on_401(monkeypatch):
    sleep_delays: list[float] = []
    monkeypatch.setattr(embedding_service.time, "sleep", lambda d: sleep_delays.append(d))
    monkeypatch.setattr(embedding_service.random, "uniform", lambda a, b: 0.0)

    attempts = 0

    class _RetryThenOkClient:
        class embeddings:
            @staticmethod
            def create(*, model, input):
                nonlocal attempts
                attempts += 1
                if attempts == 1:
                    raise _status_error(429, headers={"Retry-After": "3"}, rate_limit=True)
                return SimpleNamespace(
                    data=[SimpleNamespace(index=0, embedding=[0.5] * 3072)]
                )

    result = embedding_service.generate_embeddings_batch(
        ["retry me"],
        client=_RetryThenOkClient(),
        openai_config=azure_openai_service.ResolvedAzureOpenAIConfig(
            source="custom",
            endpoint="https://fake.openai.azure.com",
            api_key="fake-key",
            chat_deployment="chat",
            embedding_deployment="embed",
            timeout_seconds=30.0,
            embedding_profile_hash="hash-1",
        ),
    )
    assert attempts == 2
    assert sleep_delays == [3.0]
    assert len(result) == 1

    # Fail fast on 401 without sleeping or retrying
    sleep_delays.clear()
    auth_attempts = 0

    class _AuthFailClient:
        class embeddings:
            @staticmethod
            def create(*, model, input):
                nonlocal auth_attempts
                auth_attempts += 1
                raise _status_error(401)

    with pytest.raises(AIProviderResponseError, match="HTTP 401"):
        embedding_service.generate_embeddings_batch(
            ["unauthorized"],
            client=_AuthFailClient(),
            openai_config=azure_openai_service.ResolvedAzureOpenAIConfig(
                source="custom",
                endpoint="https://fake.openai.azure.com",
                api_key="bad-key",
                chat_deployment="chat",
                embedding_deployment="embed",
                timeout_seconds=30.0,
                embedding_profile_hash="hash-1",
            ),
        )
    assert auth_attempts == 1
    assert sleep_delays == []


def test_index_note_preserves_old_chunks_on_failure_and_closes_read_tx(
    db_session,
    authenticated_user,
    monkeypatch,
):
    monkeypatch.setattr(socket, "getaddrinfo", _fake_public_getaddrinfo)
    monkeypatch.setattr(settings, "AZURE_OPENAI_API_KEY", "tavya-key")
    monkeypatch.setattr(settings, "AZURE_OPENAI_ENDPOINT", "https://tavya.openai.azure.com")
    user, _ = authenticated_user
    db_session.add(
        UserAIConfig(
            user_id=user["id"],
            selected_provider="default",
            use_custom_openai=False,
        )
    )
    note = Note(user_id=user["id"], title="Alpha", content="Initial content to keep safe.")
    db_session.add(note)
    db_session.commit()
    db_session.refresh(note)

    tx_state_during_api_call: list[bool] = []

    class _GoodClient:
        class embeddings:
            @staticmethod
            def create(*, model, input):
                tx_state_during_api_call.append(db_session.in_transaction())
                batch_list = [input] if isinstance(input, str) else list(input)
                return SimpleNamespace(
                    data=[
                        SimpleNamespace(index=i, embedding=[0.2] * 3072)
                        for i in range(len(batch_list))
                    ]
                )

    count = knowledge_service.index_note(db_session, note.id, user["id"], client=_GoodClient())
    assert count == 1
    assert tx_state_during_api_call == [False]

    old_chunk = (
        db_session.query(KnowledgeChunk)
        .filter(KnowledgeChunk.note_id == note.id)
        .one()
    )
    old_chunk_id = old_chunk.id

    class _FailingClient:
        class embeddings:
            @staticmethod
            def create(*, model, input):
                raise _status_error(500)

    monkeypatch.setattr(embedding_service.time, "sleep", lambda _d: None)
    with pytest.raises(AIProviderUnavailableError):
        knowledge_service.index_note(db_session, note.id, user["id"], client=_FailingClient())

    # Old chunk ID must still exist untouched because embedding generation failed before delete!
    still_there = (
        db_session.query(KnowledgeChunk)
        .filter(KnowledgeChunk.note_id == note.id)
        .one()
    )
    assert still_there.id == old_chunk_id


# ---------------------------------------------------------------------------
# Part B: Re-index endpoints, active-job uniqueness, worker resume & yield
# ---------------------------------------------------------------------------


def test_reindex_endpoints_enqueue_prevent_duplicates_and_isolate_users(
    client,
    db_session,
    authenticated_user,
    second_authenticated_user,
    monkeypatch,
):
    monkeypatch.setattr(settings, "AZURE_OPENAI_API_KEY", "tavya-key")
    monkeypatch.setattr(settings, "AZURE_OPENAI_ENDPOINT", "https://tavya.openai.azure.com")
    monkeypatch.setattr(settings, "AZURE_OPENAI_EMBEDDING_DEPLOYMENT", "tavya-embed-large")

    user_a, headers_a = authenticated_user
    _, headers_b = second_authenticated_user

    assert client.patch("/settings/ai/mode", json={"mode": "default"}, headers=headers_a).status_code == 200

    note = Note(user_id=user_a["id"], title="Work", content="Background job test content.")
    db_session.add(note)
    db_session.commit()

    # No job yet for user B
    empty_status_b = client.get("/settings/ai/reindex/status", headers=headers_b)
    assert empty_status_b.status_code == 200
    assert empty_status_b.json() is None

    # Enqueue with force=True -> HTTP 202 pending job
    first_enqueue = client.post("/settings/ai/reindex", json={"force": True}, headers=headers_a)
    assert first_enqueue.status_code == 202
    first_job = first_enqueue.json()
    assert first_job["status"] == "pending"
    assert first_job["total_items"] == 1
    assert first_job["total_chunks"] == 1
    assert first_job["progress_percent"] == 0

    # Concurrent enqueue for the same user returns existing active job
    second_enqueue = client.post("/settings/ai/reindex", json={"force": True}, headers=headers_a)
    assert second_enqueue.status_code == 202
    assert second_enqueue.json()["id"] == first_job["id"]

    # User B cannot see User A's job
    status_b = client.get("/settings/ai/reindex/status", headers=headers_b)
    assert status_b.status_code == 200
    assert status_b.json() is None

    # DB partial unique index rejects inserting a second active job for user A directly
    duplicate_row = KnowledgeReindexJob(
        user_id=user_a["id"],
        status="processing",
        target_provider="default",
        target_model="tavya-embed-large",
        target_profile_hash="hash-1",
    )
    db_session.add(duplicate_row)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_reindex_worker_claims_recovers_resumes_and_yields_to_transcriptions(
    client,
    db_session,
    authenticated_user,
    monkeypatch,
):
    monkeypatch.setattr(socket, "getaddrinfo", _fake_public_getaddrinfo)
    monkeypatch.setattr(settings, "AZURE_OPENAI_API_KEY", "tavya-default-key")
    monkeypatch.setattr(settings, "AZURE_OPENAI_ENDPOINT", "https://tavya.openai.azure.com")
    monkeypatch.setattr(settings, "AZURE_OPENAI_EMBEDDING_DEPLOYMENT", "tavya-embed-large")

    user, headers = authenticated_user
    note1 = Note(user_id=user["id"], title="One", content="First note to index.")
    note2 = Note(user_id=user["id"], title="Two", content="Second note to index.")
    db_session.add_all([note1, note2])
    db_session.commit()
    db_session.refresh(note1)
    db_session.refresh(note2)

    # Seed BYOK and enqueue job for 2 notes
    _seed_user_byok(db_session, user_id=user["id"])

    enqueue_resp = client.post("/settings/ai/reindex", json={}, headers=headers)
    assert enqueue_resp.status_code == 202
    job_id = enqueue_resp.json()["id"]

    api_calls: list[dict] = []
    yield_after_first = False

    class _TrackingClient:
        def __init__(self, *, api_key, model):
            self.api_key = api_key
            self.model = model
            self.closed = False
            self.embeddings = self

        def create(self, *, model, input):
            batch_list = [input] if isinstance(input, str) else list(input)
            api_calls.append({"api_key": self.api_key, "model": model, "texts": batch_list})
            return SimpleNamespace(
                data=[
                    SimpleNamespace(index=i, embedding=[0.3] * 3072)
                    for i in range(len(batch_list))
                ]
            )

        def close(self):
            self.closed = True

    monkeypatch.setattr(
        reindex_worker,
        "get_azure_openai_client",
        lambda cfg=None: _TrackingClient(
            api_key=cfg.api_key if cfg else "default",
            model=cfg.embedding_deployment if cfg else "default",
        ),
    )

    # Insert a pending transcription BEFORE second item runs (by triggering it right after first item)
    rec = Recording(
        user_id=user["id"],
        title="Priority Audio",
        file_path=f"/virtual/test/{user['id']}/priority.wav",
        duration=5.0,
        source="uploaded",
        created_at=datetime.now(timezone.utc),
    )
    db_session.add(rec)
    db_session.flush()
    pending_tx = Transcription(
        recording_id=rec.id,
        status="pending",
    )
    db_session.add(pending_tx)
    db_session.commit()

    # Claim job -> process -> should check has_pending_transcription() BEFORE note1 and yield cleanly
    claimed = reindex_worker.claim_next_reindex_job()
    assert claimed == job_id
    reindex_worker.process_reindex_job(claimed, yield_on_pending_transcription=True)
    assert api_calls == []

    db_session.expire_all()
    job_row = db_session.query(KnowledgeReindexJob).filter(KnowledgeReindexJob.id == job_id).one()
    assert job_row.status == "pending"
    assert job_row.processed_items == 0

    # Mark pending transcription as completed (so it stops blocking), and verify should_stop pauses after 1 item
    pending_tx.status = "completed"
    pending_tx.full_text = "Completed audio text"
    db_session.commit()
    seg = TranscriptSegment(transcription_id=pending_tx.id, start_sec=0.0, end_sec=2.0, text="Completed audio text")
    db_session.add(seg)
    db_session.commit()

    stop_checks = 0

    def _stop_after_one_item() -> bool:
        nonlocal stop_checks
        stop_checks += 1
        return stop_checks >= 2

    claimed2 = reindex_worker.claim_next_reindex_job()
    assert claimed2 == job_id
    reindex_worker.process_reindex_job(
        claimed2,
        should_stop=_stop_after_one_item,
        yield_on_pending_transcription=True,
    )

    # Exactly note1 processed (BYOK key used!), then paused back to pending
    assert len(api_calls) == 1
    assert api_calls[0]["api_key"] == "user-byok-key-1234"
    db_session.expire_all()
    job_row = db_session.query(KnowledgeReindexJob).filter(KnowledgeReindexJob.id == job_id).one()
    assert job_row.status == "pending"
    assert job_row.processed_items == 1
    assert job_row.succeeded_items == 1

    # Simulate stale worker crash recovery: mark job processing with old heartbeat and recover
    job_row.status = "processing"
    stale_time = datetime.now(timezone.utc) - timedelta(minutes=15)
    job_row.processing_started_at = stale_time
    job_row.heartbeat_at = stale_time
    db_session.commit()

    recovered = reindex_worker.recover_interrupted_reindex_jobs(stale_after_seconds=60)
    assert recovered == 1
    db_session.expire_all()
    job_row = db_session.query(KnowledgeReindexJob).filter(KnowledgeReindexJob.id == job_id).one()
    assert job_row.status == "pending"
    assert job_row.retry_count == 1
    assert job_row.processed_items == 1  # committed progress preserved

    # Resume and finish remaining item(s): note1 MUST NOT be re-embedded!
    api_calls.clear()
    claimed3 = reindex_worker.claim_next_reindex_job()
    assert claimed3 == job_id
    reindex_worker.process_reindex_job(claimed3, yield_on_pending_transcription=False)

    # note2 + completed transcript segment indexed; note1 skipped!
    assert len(api_calls) == 2
    assert all("First note" not in " ".join(c["texts"]) for c in api_calls)
    status_resp = client.get("/settings/ai/reindex/status", headers=headers)
    assert status_resp.status_code == 200
    assert status_resp.json()["status"] == "completed"
    assert status_resp.json()["progress_percent"] == 100

    db_session.expire_all()
    refreshed_tx = db_session.query(Transcription).filter(Transcription.id == pending_tx.id).one()
    assert refreshed_tx.indexing_status == "completed"

    # Exhausted retries marks stale job failed
    exhausted = KnowledgeReindexJob(
        user_id=user["id"],
        status="processing",
        target_provider="custom",
        target_model="user-embed-large",
        target_profile_hash="hash-exhaust",
        retry_count=MAX_RETRIES,
        processing_started_at=stale_time,
        heartbeat_at=stale_time,
    )
    db_session.add(exhausted)
    db_session.commit()
    reindex_worker.recover_interrupted_reindex_jobs(stale_after_seconds=60)
    db_session.expire_all()
    assert (
        db_session.query(KnowledgeReindexJob)
        .filter(KnowledgeReindexJob.id == exhausted.id)
        .one()
        .status
    ) == "failed"


def test_reindex_worker_aborts_cleanly_if_credentials_changed_or_deleted_mid_job(
    client,
    db_session,
    authenticated_user,
    monkeypatch,
):
    monkeypatch.setattr(socket, "getaddrinfo", _fake_public_getaddrinfo)
    monkeypatch.setattr(settings, "AZURE_OPENAI_API_KEY", "tavya-default-key")
    monkeypatch.setattr(settings, "AZURE_OPENAI_ENDPOINT", "https://tavya.openai.azure.com")
    monkeypatch.setattr(settings, "AZURE_OPENAI_EMBEDDING_DEPLOYMENT", "tavya-embed-large")

    user, headers = authenticated_user
    note1 = Note(user_id=user["id"], title="First", content="Keep this chunk safe.")
    note2 = Note(user_id=user["id"], title="Second", content="Should not use mixed config.")
    db_session.add_all([note1, note2])
    db_session.commit()
    db_session.refresh(note1)
    db_session.refresh(note2)

    # Pre-seed an older 'default' chunk on note2 so we confirm it stays preserved
    db_session.add(
        KnowledgeChunk(
            user_id=user["id"],
            note_id=note2.id,
            chunk_index=0,
            content="Old preserved content.",
            embedding=[0.1] * 3072,
            embedding_provider="default",
            embedding_model="tavya-embed-large",
        )
    )
    db_session.commit()

    _seed_user_byok(
        db_session,
        user_id=user["id"],
        endpoint="https://midjob-byok.openai.azure.com",
        api_key="midjob-key-1111",
        chat_deployment="chat-1",
        embedding_deployment="embed-1",
    )

    # Case 1: User rotates/updates BYOK key or deployment mid-job (after note1 commits)
    enq1 = client.post("/settings/ai/reindex", json={}, headers=headers)
    assert enq1.status_code == 202
    job1_id = enq1.json()["id"]

    calls_case1: list[dict] = []

    class _MutateAfterFirstClient:
        def __init__(self, *, api_key, on_first_call):
            self.api_key = api_key
            self.on_first_call = on_first_call
            self.embeddings = self

        def create(self, *, model, input):
            batch_list = [input] if isinstance(input, str) else list(input)
            calls_case1.append({"api_key": self.api_key, "model": model, "texts": batch_list})
            if len(calls_case1) == 1:
                self.on_first_call()
            return SimpleNamespace(
                data=[
                    SimpleNamespace(index=i, embedding=[0.4] * 3072)
                    for i in range(len(batch_list))
                ]
            )

        def close(self):
            pass

    def _rotate_byok_config():
        cfg = db_session.query(UserAIConfig).filter(UserAIConfig.user_id == user["id"]).one()
        cfg.embedding_deployment = "embed-2"
        db_session.commit()

    monkeypatch.setattr(
        reindex_worker,
        "get_azure_openai_client",
        lambda cfg=None: _MutateAfterFirstClient(
            api_key=cfg.api_key if cfg else "default",
            on_first_call=_rotate_byok_config,
        ),
    )

    claimed1 = reindex_worker.claim_next_reindex_job()
    assert claimed1 == job1_id
    reindex_worker.process_reindex_job(claimed1, yield_on_pending_transcription=False)

    # Must stop after note1 (never call OpenAI for note2 with stale client + new deployment!)
    assert len(calls_case1) == 1
    db_session.expire_all()
    job1_row = db_session.query(KnowledgeReindexJob).filter(KnowledgeReindexJob.id == job1_id).one()
    assert job1_row.status == "failed"
    assert "changed" in (job1_row.error_message or "").lower()

    # note2's old chunk is still preserved untouched
    note2_chunk = (
        db_session.query(KnowledgeChunk)
        .filter(KnowledgeChunk.note_id == note2.id)
        .one()
    )
    assert note2_chunk.embedding_model == "tavya-embed-large"

    # Case 2: Enqueue with updated deployment -> delete BYOK credentials mid-job -> aborts without Tavya default fallback
    enq2 = client.post("/settings/ai/reindex", json={"force": True}, headers=headers)
    assert enq2.status_code == 202
    job2_id = enq2.json()["id"]
    calls_case1.clear()

    def _delete_byok_config():
        db_session.query(UserAIConfig).filter(UserAIConfig.user_id == user["id"]).delete()
        db_session.commit()

    monkeypatch.setattr(
        reindex_worker,
        "get_azure_openai_client",
        lambda cfg=None: _MutateAfterFirstClient(
            api_key=cfg.api_key if cfg else "default",
            on_first_call=_delete_byok_config,
        ),
    )

    claimed2 = reindex_worker.claim_next_reindex_job()
    assert claimed2 == job2_id
    reindex_worker.process_reindex_job(claimed2, yield_on_pending_transcription=False)

    assert len(calls_case1) == 1
    db_session.expire_all()
    job2_row = db_session.query(KnowledgeReindexJob).filter(KnowledgeReindexJob.id == job2_id).one()
    assert job2_row.status == "failed"
    assert "select an ai provider" in (job2_row.error_message or "").lower()
    assert (
        db_session.query(KnowledgeChunk)
        .filter(KnowledgeChunk.note_id == note2.id)
        .one()
        .embedding_provider
    ) == "default"


def test_transcription_worker_prioritizes_transcriptions_before_reindex(monkeypatch):
    order: list[str] = []

    monkeypatch.setattr(transcription_worker, "recover_interrupted_jobs", lambda: order.append("recover_tx"))
    monkeypatch.setattr(
        transcription_worker,
        "retry_failed_transcript_indexing",
        lambda: order.append("retry_tx_idx"),
    )
    monkeypatch.setattr(reindex_worker, "recover_interrupted_reindex_jobs", lambda: order.append("recover_ri"))

    tx_claims = iter([101, None])
    ri_claims = iter([202])

    monkeypatch.setattr(transcription_worker, "claim_next_job", lambda: next(tx_claims))
    monkeypatch.setattr(transcription_worker, "process_transcription", lambda tid: order.append(f"tx:{tid}"))
    monkeypatch.setattr(reindex_worker, "claim_next_reindex_job", lambda: next(ri_claims, None))
    monkeypatch.setattr(
        reindex_worker,
        "process_reindex_job",
        lambda jid, **kwargs: order.append(f"ri:{jid}"),
    )
    monkeypatch.setattr(transcription_worker.time, "sleep", lambda _s: order.append("sleep"))

    transcription_worker.run_worker(max_iterations=2)

    assert order == [
        "recover_tx",
        "recover_ri",
        "retry_tx_idx",
        "tx:101",
        "ri:202",
    ]
