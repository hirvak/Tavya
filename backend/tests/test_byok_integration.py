"""End-to-end integration tests for Stage 2 BYOK AI, Search, RAG, Re-index, and Worker."""

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
import json
import socket
import threading

import httpx
from openai import APIStatusError
import pytest

from app.core.config import settings
from app.core.constants import MAX_RETRIES
from app.core.encryption import encrypt_api_key
from app.models.knowledge_chunk import KnowledgeChunk
from app.models.note import Note
from app.models.recording import Recording
from app.models.transcript_segment import TranscriptSegment
from app.models.transcription import Transcription
from app.models.user_ai_config import UserAIConfig
from app.schemas.ai_notes import AINoteRequest
from app.services import (
    action_item_service,
    ai_flashcard_service,
    ai_notes_service,
    ai_question_service,
    ai_rewrite_service,
    ai_summary_service,
    azure_openai_service,
)
from app.services.ai_errors import AIProviderResponseError
from app.worker.transcription_worker import (
    _index_completed_transcript,
    process_pending_item_indexing,
    retry_failed_transcript_indexing,
)

_REAL_GETADDRINFO = socket.getaddrinfo


def _fake_public_getaddrinfo(host, port, *args, **kwargs):
    if isinstance(host, str) and (host.endswith(".azure.com") or host.endswith(".azure.us")):
        return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("20.62.128.10", 443))]
    return _REAL_GETADDRINFO(host, port, *args, **kwargs)


def _seed_user_byok(
    db_session,
    *,
    user_id: int,
    endpoint: str,
    api_key: str,
    chat_deployment: str,
    embedding_deployment: str,
    use_custom_openai: bool = True,
    last_test_status: str | None = "valid",
) -> UserAIConfig:
    row = (
        db_session.query(UserAIConfig)
        .filter(UserAIConfig.user_id == user_id)
        .first()
    )
    selected_provider = "custom" if use_custom_openai else "default"
    encrypted = encrypt_api_key(api_key, user_id=user_id)
    if row is None:
        row = UserAIConfig(
            user_id=user_id,
            selected_provider=selected_provider,
            use_custom_openai=use_custom_openai,
            azure_openai_endpoint=endpoint,
            encrypted_api_key=encrypted,
            api_key_last4=api_key[-4:],
            chat_deployment=chat_deployment,
            embedding_deployment=embedding_deployment,
            last_test_status=last_test_status,
        )
        db_session.add(row)
    else:
        row.selected_provider = selected_provider
        row.use_custom_openai = use_custom_openai
        row.azure_openai_endpoint = endpoint
        row.encrypted_api_key = encrypted
        row.api_key_last4 = api_key[-4:]
        row.chat_deployment = chat_deployment
        row.embedding_deployment = embedding_deployment
        row.last_test_status = last_test_status
    db_session.commit()
    db_session.refresh(row)
    return row


def _seed_completed_recording(
    db_session,
    *,
    user_id: int,
    title: str = "Team Sync",
    segment_text: str = "Discuss quarterly roadmap and ship release by Friday.",
) -> tuple[Recording, Transcription, TranscriptSegment]:
    rec = Recording(
        user_id=user_id,
        title=title,
        file_path=f"/virtual/test/{user_id}/sync.wav",
        duration=15.0,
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
        end_sec=5.0,
        text=segment_text,
    )
    db_session.add(seg)
    db_session.commit()
    db_session.refresh(rec)
    db_session.refresh(tx)
    db_session.refresh(seg)
    return rec, tx, seg


def _install_routing_fake_openai(
    monkeypatch,
    *,
    failing_api_keys: set[str] | None = None,
    embedding_value: float = 0.25,
) -> list[dict]:
    """Install a fake OpenAI client recording api_key, base_url, and model for every call."""
    recorded: list[dict] = []
    bad_keys = failing_api_keys or set()

    class FakeResponses:
        def __init__(self, creds):
            self.creds = creds

        def create(self, **kwargs):
            recorded.append(
                {
                    "kind": "responses",
                    "api_key": self.creds["api_key"],
                    "base_url": self.creds["base_url"],
                    "model": kwargs["model"],
                }
            )
            if self.creds["api_key"] in bad_keys:
                req = httpx.Request("POST", f"{self.creds['base_url']}responses")
                raise APIStatusError(
                    "Invalid key",
                    response=httpx.Response(401, request=req),
                    body=None,
                )

            schema_name = (
                kwargs.get("text", {}).get("format", {}).get("name") or ""
            )
            if schema_name == "ai_notes":
                payload = {
                    "title": f"Note via {self.creds['api_key']}",
                    "content": "Structured content",
                    "note_type": "detailed",
                    "language": "en",
                }
            elif schema_name == "ai_summary":
                payload = {
                    "summary": f"Summary via {self.creds['api_key']}",
                    "key_points": ["Point 1"],
                    "action_items": ["Task 1"],
                    "language": "en",
                }
            elif schema_name == "ai_rewrite":
                payload = {
                    "rewritten_text": f"Rewritten via {self.creds['api_key']}",
                    "tone": "professional",
                    "language": "en",
                }
            elif schema_name == "ai_questions":
                payload = {
                    "questions": [
                        {
                            "question": "What happened?",
                            "question_type": "short_answer",
                            "options": [],
                            "correct_answer": "Sync",
                            "explanation": "Mentioned in text.",
                        }
                    ],
                    "language": "en",
                    "difficulty": "medium",
                }
            elif schema_name == "ai_flashcards":
                payload = {
                    "flashcards": [
                        {
                            "front": "Topic?",
                            "back": "BYOK",
                            "explanation": "User-supplied credentials.",
                        }
                    ],
                    "language": "en",
                }
            else:
                payload = {"status": "ok"}

            return type("Resp", (), {"output_text": json.dumps(payload)})()

    class FakeChatCompletions:
        def __init__(self, creds):
            self.creds = creds

        def create(self, **kwargs):
            recorded.append(
                {
                    "kind": "chat.completions",
                    "api_key": self.creds["api_key"],
                    "base_url": self.creds["base_url"],
                    "model": kwargs["model"],
                }
            )
            if self.creds["api_key"] in bad_keys:
                req = httpx.Request("POST", f"{self.creds['base_url']}chat/completions")
                raise APIStatusError(
                    "Invalid key",
                    response=httpx.Response(401, request=req),
                    body=None,
                )

            messages_str = json.dumps(kwargs.get("messages", []))
            if "action_items" in messages_str:
                content = json.dumps(
                    {
                        "action_items": [
                            {
                                "task": f"Action via {self.creds['api_key']}",
                                "assignee": "Hirva",
                                "deadline": "Friday",
                                "priority": "high",
                                "source_quote": "Ship release by Friday.",
                            }
                        ]
                    }
                )
            else:
                content = f"RAG answer via {self.creds['api_key']} [Source 1]"

            msg = type("Msg", (), {"content": content})()
            choice = type("Choice", (), {"message": msg})()
            return type("ChatResp", (), {"choices": [choice]})()

    class FakeEmbeddings:
        def __init__(self, creds):
            self.creds = creds

        def create(self, **kwargs):
            recorded.append(
                {
                    "kind": "embeddings",
                    "api_key": self.creds["api_key"],
                    "base_url": self.creds["base_url"],
                    "model": kwargs["model"],
                }
            )
            if self.creds["api_key"] in bad_keys:
                req = httpx.Request("POST", f"{self.creds['base_url']}embeddings")
                raise APIStatusError(
                    "Invalid key",
                    response=httpx.Response(401, request=req),
                    body=None,
                )
            vec = [embedding_value] * 3072
            return type("EmbResp", (), {"data": [type("Item", (), {"embedding": vec})()]})()

    class FakeOpenAIClient:
        def __init__(self, **kwargs):
            creds = {
                "api_key": kwargs["api_key"],
                "base_url": kwargs["base_url"],
            }
            self.responses = FakeResponses(creds)
            self.chat = type("Chat", (), {"completions": FakeChatCompletions(creds)})()
            self.embeddings = FakeEmbeddings(creds)

    monkeypatch.setattr(azure_openai_service, "OpenAI", FakeOpenAIClient)
    return recorded


# ---------------------------------------------------------------------
# 1. AI Workspace, Recording AI, Action Items & No-Fallback Enforcement
# ---------------------------------------------------------------------


def test_ai_generation_routes_strictly_per_user_and_never_falls_back(
    client,
    db_session,
    create_authenticated_user,
    monkeypatch,
):
    monkeypatch.setattr(socket, "getaddrinfo", _fake_public_getaddrinfo)
    monkeypatch.setattr(settings, "AZURE_OPENAI_API_KEY", "tavya-default-key")
    monkeypatch.setattr(
        settings,
        "AZURE_OPENAI_ENDPOINT",
        "https://tavya-default.openai.azure.com",
    )
    monkeypatch.setattr(settings, "AZURE_OPENAI_CHAT_DEPLOYMENT", "tavya-chat")

    recorded = _install_routing_fake_openai(
        monkeypatch,
        failing_api_keys={"broken-user-key"},
    )

    user_a, headers_a = create_authenticated_user(name="User A", email="a@example.com")
    user_b, headers_b = create_authenticated_user(name="User B", email="b@example.com")
    user_c, headers_c = create_authenticated_user(name="User C", email="c@example.com")

    assert client.patch("/settings/ai/mode", json={"mode": "default"}, headers=headers_c).status_code == 200

    _seed_user_byok(
        db_session,
        user_id=user_a["id"],
        endpoint="https://alpha-ai.openai.azure.com",
        api_key="alpha-key-1111",
        chat_deployment="alpha-chat",
        embedding_deployment="alpha-embed",
    )
    _seed_user_byok(
        db_session,
        user_id=user_b["id"],
        endpoint="https://beta-ai.cognitiveservices.azure.com",
        api_key="broken-user-key",
        chat_deployment="beta-chat",
        embedding_deployment="beta-embed",
    )

    # User A uses custom credentials across all OpenAI workspace tools
    for payload in [
        {"tool": "notes", "text": "Meeting notes source", "language": "en", "note_type": "detailed"},
        {"tool": "summary", "text": "Summary source", "language": "en"},
        {"tool": "rewrite", "text": "Rewrite source", "language": "en", "tone": "professional"},
        {"tool": "questions", "text": "Question source", "language": "en", "question_count": 1},
        {"tool": "flashcards", "text": "Flashcard source", "language": "en", "flashcard_count": 1},
    ]:
        resp = client.post("/ai-workspace/generate", json=payload, headers=headers_a)
        assert resp.status_code == 200

    assert len(recorded) == 5
    assert all(call["api_key"] == "alpha-key-1111" for call in recorded)
    assert all(call["model"] == "alpha-chat" for call in recorded)
    assert all(
        call["base_url"] == "https://alpha-ai.openai.azure.com/openai/v1/"
        for call in recorded
    )

    # Recording summary, AI notes, and action-item extraction also use User A's BYOK
    rec_a, _, _ = _seed_completed_recording(db_session, user_id=user_a["id"])
    recorded.clear()

    assert client.post(
        f"/recordings/{rec_a.id}/transcription/summary",
        json={"language": "en"},
        headers=headers_a,
    ).status_code == 200
    assert client.post(
        f"/recordings/{rec_a.id}/transcription/ai-notes",
        json={"note_type": "detailed", "language": "en"},
        headers=headers_a,
    ).status_code == 200
    assert client.post(
        "/action-items/extract",
        json={"text": "Ship release by Friday."},
        headers=headers_a,
    ).status_code == 200
    assert client.post(
        f"/action-items/extract/recording/{rec_a.id}",
        headers=headers_a,
    ).status_code == 200

    assert len(recorded) == 4
    assert all(call["api_key"] == "alpha-key-1111" for call in recorded)

    # User C (default) uses Tavya default credentials
    recorded.clear()
    resp_c = client.post(
        "/ai-workspace/generate",
        json={"tool": "summary", "text": "Default test", "language": "en"},
        headers=headers_c,
    )
    assert resp_c.status_code == 200
    assert recorded[0]["api_key"] == "tavya-default-key"
    assert recorded[0]["model"] == "tavya-chat"

    # User B (broken BYOK) MUST fail explicitly and NEVER fall back to Tavya default!
    recorded.clear()
    fail_ws = client.post(
        "/ai-workspace/generate",
        json={"tool": "summary", "text": "Should fail", "language": "en"},
        headers=headers_b,
    )
    assert fail_ws.status_code == 502
    assert "custom Azure OpenAI" in fail_ws.json()["detail"]
    assert "broken-user-key" not in fail_ws.json()["detail"]
    assert len(recorded) == 1
    assert recorded[0]["api_key"] == "broken-user-key"

    # After runtime 401 invalidated User B's BYOK status, subsequent calls are locked (403) until re-verified
    assert client.post(
        "/action-items/extract",
        json={"text": "Locked after invalidation"},
        headers=headers_b,
    ).status_code == 403

    # Even if forced back to verified state with a bad key, /action-items/extract also fails 502 without fallback
    b_cfg = db_session.query(UserAIConfig).filter(UserAIConfig.user_id == user_b["id"]).one()
    b_cfg.last_test_status = "valid"
    db_session.commit()

    fail_ai = client.post(
        "/action-items/extract",
        json={"text": "Should also fail"},
        headers=headers_b,
    )
    assert fail_ai.status_code == 502
    assert "custom Azure OpenAI" in fail_ai.json()["detail"]
    assert all(call["api_key"] == "broken-user-key" for call in recorded)


# ---------------------------------------------------------------------
# 2. Embeddings, Search, RAG & Safe Re-Indexing
# ---------------------------------------------------------------------


def test_embeddings_search_rag_and_safe_reindexing_preserve_existing_chunks(
    client,
    db_session,
    authenticated_user,
    monkeypatch,
):
    monkeypatch.setattr(socket, "getaddrinfo", _fake_public_getaddrinfo)
    monkeypatch.setattr(settings, "AZURE_OPENAI_API_KEY", "tavya-default-key")
    monkeypatch.setattr(
        settings,
        "AZURE_OPENAI_ENDPOINT",
        "https://tavya-default.openai.azure.com",
    )
    monkeypatch.setattr(settings, "AZURE_OPENAI_CHAT_DEPLOYMENT", "tavya-chat")
    monkeypatch.setattr(
        settings,
        "AZURE_OPENAI_EMBEDDING_DEPLOYMENT",
        "tavya-embed-large",
    )

    recorded = _install_routing_fake_openai(
        monkeypatch,
        failing_api_keys={"bad-byok-key"},
    )
    user, headers = authenticated_user
    assert client.patch("/settings/ai/mode", json={"mode": "default"}, headers=headers).status_code == 200

    # 1. Create note while on Tavya default -> queued immediately, worker stamps chunk with 'default'
    note_resp = client.post(
        "/notes/",
        json={"title": "Quarterly Plan", "content": "Launch Tavya BYOK securely."},
        headers=headers,
    )
    assert note_resp.status_code == 201
    assert note_resp.json()["indexing_status"] == "pending"
    note_id = note_resp.json()["id"]
    assert process_pending_item_indexing() is True

    chunk = (
        db_session.query(KnowledgeChunk)
        .filter(KnowledgeChunk.note_id == note_id)
        .one()
    )
    assert chunk.embedding_provider == "default"
    assert chunk.embedding_model == "tavya-embed-large"
    assert chunk.embedding_profile_hash is not None

    # 2. Switch user to custom BYOK (verified)
    config_row = (
        db_session.query(UserAIConfig)
        .filter(UserAIConfig.user_id == user["id"])
        .one()
    )
    config_row.selected_provider = "custom"
    config_row.use_custom_openai = True
    config_row.azure_openai_endpoint = "https://byok-user.openai.azure.com"
    config_row.encrypted_api_key = encrypt_api_key("byok-key-9999", user_id=user["id"])
    config_row.api_key_last4 = "9999"
    config_row.chat_deployment = "byok-chat"
    config_row.embedding_deployment = "byok-embed-large"
    config_row.last_test_status = "valid"
    db_session.commit()

    # 3. Search & RAG with custom BYOK BEFORE re-indexing:
    # Existing 'default' chunk MUST NOT be silently hidden, and compatibility metadata reports outdated count!
    recorded.clear()
    search_resp = client.get(
        "/search/semantic",
        params={"q": "BYOK"},
        headers=headers,
    )
    assert search_resp.status_code == 200
    search_data = search_resp.json()
    assert search_data["total"] == 1
    assert search_data["needs_reindex"] is True
    assert search_data["outdated_chunks_count"] == 1
    assert search_data["items"][0]["embedding_compatible"] is False
    assert recorded[0]["api_key"] == "byok-key-9999"
    assert recorded[0]["model"] == "byok-embed-large"

    recorded.clear()
    rag_resp = client.post(
        "/ask",
        json={"question": "What are we launching?"},
        headers=headers,
    )
    assert rag_resp.status_code == 200
    rag_data = rag_resp.json()
    assert rag_data["total_sources"] == 1
    assert rag_data["needs_reindex"] is True
    assert rag_data["sources"][0]["embedding_compatible"] is False
    assert [c["api_key"] for c in recorded] == ["byok-key-9999", "byok-key-9999"]
    assert recorded[1]["model"] == "byok-chat"

    # 4. If user switches to a broken BYOK key and attempts re-index -> preserves existing chunk!
    from app.worker.reindex_worker import claim_next_reindex_job, process_reindex_job

    config_row = (
        db_session.query(UserAIConfig)
        .filter(UserAIConfig.user_id == user["id"])
        .one()
    )
    config_row.encrypted_api_key = encrypt_api_key("bad-byok-key", user_id=user["id"])
    db_session.commit()

    fail_enqueue = client.post("/settings/ai/reindex", json={}, headers=headers)
    assert fail_enqueue.status_code == 202
    assert fail_enqueue.json()["status"] == "pending"

    claimed_fail_id = claim_next_reindex_job()
    assert claimed_fail_id == fail_enqueue.json()["id"]
    process_reindex_job(claimed_fail_id, yield_on_pending_transcription=False)

    fail_status = client.get("/settings/ai/reindex/status", headers=headers)
    assert fail_status.status_code == 200
    assert fail_status.json()["status"] == "failed"
    assert fail_status.json()["failed_items"] == 1
    assert fail_status.json()["error_message"]
    # Original chunk is still intact (not deleted!)
    assert (
        db_session.query(KnowledgeChunk)
        .filter(KnowledgeChunk.note_id == note_id)
        .count()
    ) == 1

    # 5. Restore valid BYOK key & pass Test Connection -> unlocks and updates chunk profile cleanly
    config_row.encrypted_api_key = encrypt_api_key("byok-key-9999", user_id=user["id"])
    db_session.commit()
    assert client.post("/settings/ai/test", json={}, headers=headers).json()["success"] is True

    ok_enqueue = client.post("/settings/ai/reindex", json={}, headers=headers)
    assert ok_enqueue.status_code == 202
    claimed_ok_id = claim_next_reindex_job()
    assert claimed_ok_id == ok_enqueue.json()["id"]
    process_reindex_job(claimed_ok_id, yield_on_pending_transcription=False)

    ok_status = client.get("/settings/ai/reindex/status", headers=headers)
    assert ok_status.status_code == 200
    assert ok_status.json()["status"] == "completed"
    assert ok_status.json()["succeeded_items"] == 1
    assert ok_status.json()["failed_items"] == 0
    assert ok_status.json()["progress_percent"] == 100

    db_session.expire_all()
    updated_chunk = (
        db_session.query(KnowledgeChunk)
        .filter(KnowledgeChunk.note_id == note_id)
        .one()
    )
    assert updated_chunk.embedding_provider == "custom"
    assert updated_chunk.embedding_model == "byok-embed-large"

    post_search = client.get("/search/semantic", params={"q": "BYOK"}, headers=headers)
    assert post_search.status_code == 200
    assert post_search.json()["needs_reindex"] is False
    assert post_search.json()["items"][0]["embedding_compatible"] is True


def test_semantic_search_and_rag_do_not_fall_back_on_broken_byok(
    client,
    db_session,
    authenticated_user,
    monkeypatch,
):
    monkeypatch.setattr(socket, "getaddrinfo", _fake_public_getaddrinfo)
    monkeypatch.setattr(settings, "AZURE_OPENAI_API_KEY", "tavya-default-key")
    monkeypatch.setattr(
        settings,
        "AZURE_OPENAI_ENDPOINT",
        "https://tavya-default.openai.azure.com",
    )

    recorded = _install_routing_fake_openai(
        monkeypatch,
        failing_api_keys={"broken-search-key"},
    )
    user, headers = authenticated_user
    assert client.patch("/settings/ai/mode", json={"mode": "default"}, headers=headers).status_code == 200

    _seed_user_byok(
        db_session,
        user_id=user["id"],
        endpoint="https://broken-search.openai.azure.com",
        api_key="broken-search-key",
        chat_deployment="chat-dep",
        embedding_deployment="embed-dep",
    )

    search_resp = client.get("/search/semantic", params={"q": "test"}, headers=headers)
    assert search_resp.status_code == 502
    assert "custom Azure OpenAI" in search_resp.json()["detail"]

    # Runtime 401 locks subsequent calls (403) until re-verified
    assert client.post("/ask", json={"question": "test?"}, headers=headers).status_code == 403

    cfg_row = db_session.query(UserAIConfig).filter(UserAIConfig.user_id == user["id"]).one()
    cfg_row.last_test_status = "valid"
    db_session.commit()

    rag_resp = client.post("/ask", json={"question": "test?"}, headers=headers)
    assert rag_resp.status_code == 502
    assert "custom Azure OpenAI" in rag_resp.json()["detail"]

    assert all(call["api_key"] == "broken-search-key" for call in recorded)


# ---------------------------------------------------------------------
# 3. Worker BYOK Indexing, Failure Persistence, Retry & Manual Re-Index
# ---------------------------------------------------------------------


def test_worker_byok_indexing_failure_retry_and_manual_reindex(
    client,
    db_session,
    worker_session_factory,
    authenticated_user,
    monkeypatch,
):
    monkeypatch.setattr(socket, "getaddrinfo", _fake_public_getaddrinfo)
    monkeypatch.setattr(settings, "AZURE_OPENAI_API_KEY", "tavya-default-key")
    monkeypatch.setattr(
        settings,
        "AZURE_OPENAI_ENDPOINT",
        "https://tavya-default.openai.azure.com",
    )

    recorded = _install_routing_fake_openai(
        monkeypatch,
        failing_api_keys={"worker-broken-key"},
    )
    user, headers = authenticated_user
    assert client.patch("/settings/ai/mode", json={"mode": "default"}, headers=headers).status_code == 200

    config_row = _seed_user_byok(
        db_session,
        user_id=user["id"],
        endpoint="https://worker-byok.openai.azure.com",
        api_key="worker-broken-key",
        chat_deployment="w-chat",
        embedding_deployment="w-embed",
    )
    rec, tx, _ = _seed_completed_recording(db_session, user_id=user["id"])

    # 1. Worker indexing fails on broken BYOK key -> never falls back, persists failure metadata
    _index_completed_transcript(rec.id)
    db_session.expire_all()
    tx_after_fail = db_session.query(Transcription).filter(Transcription.id == tx.id).one()
    assert tx_after_fail.status == "completed"
    assert tx_after_fail.indexing_status == "failed"
    assert tx_after_fail.indexing_attempts == 1
    assert tx_after_fail.indexing_error is not None
    assert "worker-broken-key" not in tx_after_fail.indexing_error
    assert all(call["api_key"] == "worker-broken-key" for call in recorded)
    db_session.refresh(config_row)
    assert config_row.last_test_status == "invalid"

    # 2. User fixes and re-verifies BYOK key -> worker retry picks up failed job and succeeds!
    config_row.encrypted_api_key = encrypt_api_key("worker-valid-key", user_id=user["id"])
    config_row.last_test_status = "valid"
    db_session.commit()
    recorded.clear()

    retried_count = retry_failed_transcript_indexing()
    assert retried_count == 1
    db_session.expire_all()

    tx_after_retry = db_session.query(Transcription).filter(Transcription.id == tx.id).one()
    assert tx_after_retry.indexing_status == "completed"
    assert tx_after_retry.indexing_error is None
    assert tx_after_retry.indexing_attempts == 2
    assert tx_after_retry.indexed_at is not None
    assert all(call["api_key"] == "worker-valid-key" for call in recorded)

    # Chunks stamped with custom worker profile
    chunk = (
        db_session.query(KnowledgeChunk)
        .filter(KnowledgeChunk.user_id == user["id"])
        .one()
    )
    assert chunk.embedding_provider == "custom"
    assert chunk.embedding_model == "w-embed"

    # 3. Exhausted retries are skipped by automatic retry loop, but manual endpoint works
    tx_after_retry.indexing_status = "failed"
    tx_after_retry.indexing_attempts = MAX_RETRIES
    db_session.commit()

    assert retry_failed_transcript_indexing() == 0

    manual_resp = client.post(
        f"/recordings/{rec.id}/transcription/reindex",
        headers=headers,
    )
    assert manual_resp.status_code == 200
    assert manual_resp.json()["indexing_status"] == "completed"


def test_concurrent_users_contextvar_isolation_under_overlapping_requests(
    client,
    db_session,
    authenticated_user,
    second_authenticated_user,
    monkeypatch,
):
    monkeypatch.setattr(socket, "getaddrinfo", _fake_public_getaddrinfo)
    monkeypatch.setattr(settings, "AZURE_OPENAI_API_KEY", "tavya-default-key")
    monkeypatch.setattr(
        settings,
        "AZURE_OPENAI_ENDPOINT",
        "https://tavya-default.openai.azure.com",
    )
    monkeypatch.setattr(settings, "AZURE_OPENAI_CHAT_DEPLOYMENT", "tavya-chat")

    user_a, headers_a = authenticated_user
    user_b, headers_b = second_authenticated_user

    _seed_user_byok(
        db_session,
        user_id=user_a["id"],
        endpoint="https://concurrent-a.openai.azure.com",
        api_key="concurrent-key-aaaa",
        chat_deployment="chat-a",
        embedding_deployment="embed-a",
    )
    _seed_user_byok(
        db_session,
        user_id=user_b["id"],
        endpoint="https://concurrent-b.openai.azure.com",
        api_key="concurrent-key-bbbb",
        chat_deployment="chat-b",
        embedding_deployment="embed-b",
    )

    barrier = threading.Barrier(2, timeout=5)
    lock = threading.Lock()
    recorded: list[dict] = []

    class _ConcurrentFakeClient:
        def __init__(self, *, api_key, base_url):
            self.api_key = api_key
            self.base_url = base_url
            self.responses = self

        def create(self, **kwargs):
            # Force both user requests to be simultaneously in flight before generating output
            barrier.wait()
            with lock:
                recorded.append(
                    {
                        "api_key": self.api_key,
                        "base_url": self.base_url,
                        "model": kwargs["model"],
                        "context_key": getattr(
                            azure_openai_service.get_active_openai_config(),
                            "api_key",
                            None,
                        ),
                    }
                )
            return type(
                "Resp",
                (),
                {
                    "output_text": json.dumps(
                        {
                            "rewritten_text": f"Rewritten with {self.api_key}",
                            "tone": "professional",
                            "language": "en",
                        }
                    )
                },
            )()

        def close(self):
            pass

    def _fake_factory(**kwargs):
        return _ConcurrentFakeClient(
            api_key=kwargs["api_key"],
            base_url=kwargs["base_url"],
        )

    monkeypatch.setattr(azure_openai_service, "OpenAI", _fake_factory)

    def _call_workspace(auth_headers):
        return client.post(
            "/ai-workspace/generate",
            json={
                "tool": "rewrite",
                "text": "Synchronize credentials concurrently.",
                "tone": "professional",
                "language": "en",
            },
            headers=auth_headers,
        )

    with ThreadPoolExecutor(max_workers=2) as pool:
        fut_a = pool.submit(_call_workspace, headers_a)
        fut_b = pool.submit(_call_workspace, headers_b)
        resp_a = fut_a.result(timeout=10)
        resp_b = fut_b.result(timeout=10)

    assert resp_a.status_code == 200
    assert resp_b.status_code == 200
    assert "concurrent-key-aaaa" in resp_a.json()["result"]["rewritten_text"]
    assert "concurrent-key-bbbb" in resp_b.json()["result"]["rewritten_text"]
    assert all(entry["api_key"] == entry["context_key"] for entry in recorded)
    assert azure_openai_service.get_active_openai_config() is None


def test_cross_user_isolation_and_broken_byok_on_note_and_segment_writes(
    client,
    db_session,
    authenticated_user,
    second_authenticated_user,
    monkeypatch,
):
    monkeypatch.setattr(socket, "getaddrinfo", _fake_public_getaddrinfo)
    monkeypatch.setattr(settings, "AZURE_OPENAI_API_KEY", "tavya-default-key")
    monkeypatch.setattr(
        settings,
        "AZURE_OPENAI_ENDPOINT",
        "https://tavya-default.openai.azure.com",
    )

    recorded = _install_routing_fake_openai(
        monkeypatch,
        failing_api_keys={"broken-write-key"},
    )
    user_a, headers_a = authenticated_user
    user_b, headers_b = second_authenticated_user

    # User A creates a note and a completed recording
    rec_a, tx_a, seg_a = _seed_completed_recording(
        db_session,
        user_id=user_a["id"],
        title="Private User A Call",
        segment_text="Confidential quarterly figures.",
    )
    note_a_resp = client.post(
        "/notes/",
        json={"title": "Private Note A", "content": "Only for user A."},
        headers=headers_a,
    )
    assert note_a_resp.status_code == 201
    note_a_id = note_a_resp.json()["id"]

    # Give User B broken BYOK credentials; verify User B gets 404 on User A's resources and NEVER triggers OpenAI
    _seed_user_byok(
        db_session,
        user_id=user_b["id"],
        endpoint="https://user-b-broken.openai.azure.com",
        api_key="broken-write-key",
        chat_deployment="b-chat",
        embedding_deployment="b-embed",
    )
    recorded.clear()

    assert (
        client.post(
            f"/recordings/{rec_a.id}/transcription/summary",
            json={"language": "en"},
            headers=headers_b,
        ).status_code
        == 404
    )
    assert (
        client.post(
            f"/recordings/{rec_a.id}/transcription/ai-notes",
            json={"note_type": "detailed", "language": "en"},
            headers=headers_b,
        ).status_code
        == 404
    )
    assert (
        client.post(
            f"/recordings/{rec_a.id}/transcription/reindex",
            headers=headers_b,
        ).status_code
        == 404
    )
    assert (
        client.post(
            f"/action-items/extract/note/{note_a_id}",
            headers=headers_b,
        ).status_code
        == 404
    )
    assert (
        client.post(
            f"/action-items/extract/recording/{rec_a.id}",
            headers=headers_b,
        ).status_code
        == 404
    )
    assert recorded == []

    # Broken BYOK on Note creation & Transcript segment edit: writes persist immediately without
    # calling OpenAI, and worker indexing uses User B/A's broken key ONLY (zero Tavya default fallback).
    note_b_resp = client.post(
        "/notes/",
        json={"title": "User B Note", "content": "Note saved despite broken BYOK."},
        headers=headers_b,
    )
    assert note_b_resp.status_code == 201
    assert note_b_resp.json()["indexing_status"] == "pending"
    assert recorded == []
    note_b_id = note_b_resp.json()["id"]

    assert process_pending_item_indexing() is True
    assert len(recorded) >= 1
    assert all(c["api_key"] == "broken-write-key" for c in recorded)
    assert (
        db_session.query(KnowledgeChunk)
        .filter(KnowledgeChunk.note_id == note_b_id)
        .count()
    ) == 0

    recorded.clear()
    _seed_user_byok(
        db_session,
        user_id=user_a["id"],
        endpoint="https://user-a-broken.openai.azure.com",
        api_key="broken-write-key",
        chat_deployment="a-chat",
        embedding_deployment="a-embed",
    )
    seg_edit_resp = client.patch(
        f"/recordings/{rec_a.id}/transcription/segments/{seg_a.id}",
        json={"text": "Updated confidential transcript text."},
        headers=headers_a,
    )
    assert seg_edit_resp.status_code == 200
    assert seg_edit_resp.json()["text"] == "Updated confidential transcript text."
    assert recorded == []

    assert process_pending_item_indexing() is True
    assert len(recorded) >= 1
    assert all(c["api_key"] == "broken-write-key" for c in recorded)
    assert (
        db_session.query(KnowledgeChunk)
        .filter(KnowledgeChunk.transcript_segment_id == seg_a.id)
        .count()
    ) == 0


def test_direct_ai_service_calls_close_clients_and_attribute_custom_errors_without_contextvar(
    monkeypatch,
):
    custom_cfg = azure_openai_service.ResolvedAzureOpenAIConfig(
        api_key="direct-custom-key",
        endpoint="https://direct-byok.openai.azure.com",
        chat_deployment="direct-chat",
        embedding_deployment="direct-embed",
        timeout_seconds=30,
        source="custom",
        embedding_profile_hash="direct-hash",
    )
    monkeypatch.setattr(socket, "getaddrinfo", _fake_public_getaddrinfo)

    closed_count = 0

    class _FailingDirectClient:
        def __init__(self, *, fail_code=401):
            self.fail_code = fail_code
            self.responses = self
            self.chat = type("Chat", (), {"completions": self})()

        def create(self, **kwargs):
            req = httpx.Request("POST", "https://direct-byok.openai.azure.com/openai/v1/responses")
            raise APIStatusError(
                "Unauthorized",
                response=httpx.Response(self.fail_code, request=req),
                body=None,
            )

        def close(self):
            nonlocal closed_count
            closed_count += 1

    monkeypatch.setattr(
        ai_summary_service,
        "get_azure_openai_client",
        lambda cfg=None: _FailingDirectClient(),
    )
    monkeypatch.setattr(
        ai_notes_service,
        "get_azure_openai_client",
        lambda cfg=None: _FailingDirectClient(),
    )
    monkeypatch.setattr(
        ai_rewrite_service,
        "get_azure_openai_client",
        lambda cfg=None: _FailingDirectClient(),
    )
    monkeypatch.setattr(
        ai_question_service,
        "get_azure_openai_client",
        lambda cfg=None: _FailingDirectClient(),
    )
    monkeypatch.setattr(
        ai_flashcard_service,
        "get_azure_openai_client",
        lambda cfg=None: _FailingDirectClient(),
    )
    monkeypatch.setattr(
        action_item_service,
        "get_azure_openai_client",
        lambda cfg=None: _FailingDirectClient(),
    )

    with pytest.raises(AIProviderResponseError, match="custom Azure OpenAI API key") as err1:
        ai_summary_service.generate_summary("Test transcript", "en", openai_config=custom_cfg)
    assert err1.value.source == "custom"

    with pytest.raises(AIProviderResponseError, match="custom Azure OpenAI API key") as err2:
        ai_notes_service.generate_ai_notes(
            "Test transcript",
            AINoteRequest(note_type="detailed", language="en"),
            openai_config=custom_cfg,
        )
    assert err2.value.source == "custom"

    with pytest.raises(AIProviderResponseError, match="custom Azure OpenAI API key") as err3:
        ai_rewrite_service.rewrite_text(
            "Rewrite me",
            "professional",
            "en",
            openai_config=custom_cfg,
        )
    assert err3.value.source == "custom"

    with pytest.raises(AIProviderResponseError, match="custom Azure OpenAI API key") as err4:
        ai_question_service.generate_questions(
            "Source text",
            "short_answer",
            "medium",
            1,
            "en",
            openai_config=custom_cfg,
        )
    assert err4.value.source == "custom"

    with pytest.raises(AIProviderResponseError, match="custom Azure OpenAI API key") as err5:
        ai_flashcard_service.generate_flashcards(
            "Source text",
            1,
            "en",
            openai_config=custom_cfg,
        )
    assert err5.value.source == "custom"

    with pytest.raises(AIProviderResponseError, match="custom Azure OpenAI API key") as err6:
        action_item_service.extract_action_items(
            "Finish report by Friday.",
            openai_config=custom_cfg,
        )
    assert err6.value.source == "custom"

    # Every one of the 6 direct calls must have explicitly closed its client in finally:
    assert closed_count == 6
