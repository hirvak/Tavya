"""Comprehensive tests for AI provider selection & AI Workspace access gating."""

from datetime import datetime, timezone
import json
import socket

import httpx
from openai import APIStatusError

from app.core.config import settings
from app.models.action_item import ActionItem
from app.models.knowledge_chunk import KnowledgeChunk
from app.models.note import Note
from app.models.recording import Recording
from app.models.transcript_segment import TranscriptSegment
from app.models.transcription import Transcription
from app.models.user_ai_config import UserAIConfig
from app.services import azure_openai_service

_REAL_GETADDRINFO = socket.getaddrinfo


def _fake_public_getaddrinfo(host, port, *args, **kwargs):
    if isinstance(host, str) and (host.endswith(".azure.com") or host.endswith(".azure.us")):
        return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("20.62.128.10", 443))]
    return _REAL_GETADDRINFO(host, port, *args, **kwargs)


def _seed_user_resources(db_session, *, user_id: int) -> tuple[Note, Recording]:
    note = Note(
        user_id=user_id,
        title="Roadmap Note",
        content="Ship AI gating cleanly before Friday.",
    )
    db_session.add(note)
    db_session.flush()

    rec = Recording(
        user_id=user_id,
        title="Product Call",
        file_path=f"/virtual/test/{user_id}/call.wav",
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
        full_text="Ship AI gating cleanly before Friday.",
        completed_at=datetime.now(timezone.utc),
    )
    db_session.add(tx)
    db_session.flush()

    seg = TranscriptSegment(
        transcription_id=tx.id,
        start_sec=0.0,
        end_sec=4.0,
        text="Ship AI gating cleanly before Friday.",
    )
    db_session.add(seg)
    db_session.commit()
    db_session.refresh(note)
    db_session.refresh(rec)
    return note, rec


def _install_fake_openai(
    monkeypatch,
    *,
    failing_keys: set[str] | None = None,
    recorded: list[dict] | None = None,
):
    bad_keys = failing_keys or set()
    calls = recorded if recorded is not None else []

    class _FakeClient:
        def __init__(self, *, api_key, base_url, **kwargs):
            self.api_key = api_key
            self.base_url = base_url
            self.responses = type(
                "Responses",
                (),
                {"create": self._responses_create},
            )()
            self.chat = type(
                "Chat",
                (),
                {"completions": type("Completions", (), {"create": self._chat_create})()},
            )()
            self.embeddings = type(
                "Embeddings",
                (),
                {"create": self._embeddings_create},
            )()

        def _check_key(self):
            if self.api_key in bad_keys:
                req = httpx.Request("POST", f"{self.base_url}responses")
                raise APIStatusError(
                    "Invalid API key",
                    response=httpx.Response(401, request=req),
                    body=None,
                )

        def _responses_create(self, **kwargs):
            calls.append({"kind": "responses", "api_key": self.api_key, "model": kwargs["model"]})
            self._check_key()
            schema_name = kwargs.get("text", {}).get("format", {}).get("name") or ""
            if schema_name == "ai_rewrite":
                payload = {
                    "rewritten_text": f"Rewritten via {self.api_key}",
                    "tone": "professional",
                    "language": "en",
                }
            elif schema_name == "ai_summary":
                payload = {
                    "summary": f"Summary via {self.api_key}",
                    "key_points": ["Key 1"],
                    "action_items": [],
                    "language": "en",
                }
            else:
                payload = {"status": "ok"}
            return type("Resp", (), {"output_text": json.dumps(payload)})()

        def _chat_create(self, **kwargs):
            calls.append({"kind": "chat", "api_key": self.api_key, "model": kwargs["model"]})
            self._check_key()
            return type(
                "ChatResp",
                (),
                {
                    "choices": [
                        type(
                            "Choice",
                            (),
                            {
                                "message": type(
                                    "Msg",
                                    (),
                                    {"content": f"RAG answer via {self.api_key}"},
                                )()
                            },
                        )()
                    ]
                },
            )()

        def _embeddings_create(self, **kwargs):
            calls.append({"kind": "embeddings", "api_key": self.api_key, "model": kwargs["model"]})
            self._check_key()
            raw = kwargs["input"]
            count = 1 if isinstance(raw, str) else len(raw)
            return type(
                "EmbResp",
                (),
                {
                    "data": [
                        type("Item", (), {"index": i, "embedding": [0.2] * 3072})()
                        for i in range(count)
                    ]
                },
            )()

        def close(self):
            pass

    monkeypatch.setattr(azure_openai_service, "OpenAI", _FakeClient)
    return calls


def _assert_all_ai_endpoints_locked(client, headers, *, note_id: int, recording_id: int):
    for method, path, payload in [
        ("POST", "/ai-workspace/generate", {"tool": "rewrite", "text": "Hello world", "language": "en"}),
        ("POST", "/ai-workspace/generate", {"tool": "translation", "text": "Hello", "target_language": "hi"}),
        ("POST", "/ask", {"question": "What is the plan?"}),
        ("GET", "/search/semantic?q=roadmap", None),
        ("POST", "/action-items/extract", {"text": "Ship feature by Friday."}),
        ("POST", f"/action-items/extract/note/{note_id}", None),
        ("POST", f"/action-items/extract/recording/{recording_id}", None),
        ("POST", f"/recordings/{recording_id}/transcription/summary", {"language": "en"}),
        ("POST", f"/recordings/{recording_id}/transcription/ai-notes", {"note_type": "detailed", "language": "en"}),
        ("POST", f"/recordings/{recording_id}/transcription/reindex", None),
        ("POST", "/settings/ai/reindex", {}),
    ]:
        if method == "POST":
            resp = client.post(path, json=payload, headers=headers)
        else:
            resp = client.get(path, headers=headers)
        assert resp.status_code == 403, f"Expected 403 for {method} {path}, got {resp.status_code}: {resp.text}"


def test_first_time_user_sees_locked_ai_and_preserves_non_ai_features(
    client,
    db_session,
    authenticated_user,
    monkeypatch,
):
    monkeypatch.setattr(settings, "AZURE_OPENAI_API_KEY", "tavya-default-key")
    monkeypatch.setattr(settings, "AZURE_OPENAI_ENDPOINT", "https://tavya-default.openai.azure.com")
    calls = _install_fake_openai(monkeypatch)

    user, headers = authenticated_user
    note, rec = _seed_user_resources(db_session, user_id=user["id"])

    # 1. Settings reports unselected/locked even when server defaults exist
    status_resp = client.get("/settings/ai", headers=headers)
    assert status_resp.status_code == 200
    status_data = status_resp.json()
    assert status_data["mode"] == "unset"
    assert status_data["selected_provider"] is None
    assert status_data["ai_access_unlocked"] is False
    assert status_data["ai_lock_reason"]

    # 2. All AI endpoints enforce 403 without invoking OpenAI
    _assert_all_ai_endpoints_locked(client, headers, note_id=note.id, recording_id=rec.id)
    assert calls == []

    # 3. Non-AI functionality remains completely accessible
    create_note = client.post(
        "/notes/",
        json={"title": "Plain Note", "content": "Works even while AI is locked."},
        headers=headers,
    )
    assert create_note.status_code == 201
    assert client.get("/notes/", headers=headers).status_code == 200
    assert client.get("/recordings/", headers=headers).status_code == 200
    assert client.get(f"/recordings/{rec.id}/transcription", headers=headers).status_code == 200
    assert client.get("/search/segments?q=Friday", headers=headers).status_code == 200

    save_action_resp = client.post(
        "/action-items/save",
        json={
            "task": "Manual task",
            "priority": "medium",
            "source_type": "note",
            "note_id": note.id,
            "source_quote": "Ship AI gating cleanly before Friday.",
        },
        headers=headers,
    )
    assert save_action_resp.status_code == 201
    saved_item_id = save_action_resp.json()["id"]
    assert client.get("/action-items/", headers=headers).status_code == 200
    assert client.patch(f"/action-items/{saved_item_id}", json={"status": "completed"}, headers=headers).status_code == 200


def test_default_provider_selection_unlocks_iff_configured(
    client,
    db_session,
    authenticated_user,
    monkeypatch,
):
    monkeypatch.setattr(socket, "getaddrinfo", _fake_public_getaddrinfo)
    user, headers = authenticated_user
    note, rec = _seed_user_resources(db_session, user_id=user["id"])
    calls = _install_fake_openai(monkeypatch)

    # Server defaults missing -> selecting Default still keeps AI locked
    monkeypatch.setattr(settings, "AZURE_OPENAI_API_KEY", "")
    monkeypatch.setattr(settings, "AZURE_OPENAI_ENDPOINT", "")
    select_unconfigured = client.patch("/settings/ai/mode", json={"mode": "default"}, headers=headers)
    assert select_unconfigured.status_code == 200
    assert select_unconfigured.json()["mode"] == "default"
    assert select_unconfigured.json()["ai_access_unlocked"] is False
    _assert_all_ai_endpoints_locked(client, headers, note_id=note.id, recording_id=rec.id)
    assert calls == []

    # Server defaults configured -> unlocked immediately
    monkeypatch.setattr(settings, "AZURE_OPENAI_API_KEY", "tavya-default-key")
    monkeypatch.setattr(settings, "AZURE_OPENAI_ENDPOINT", "https://tavya-default.openai.azure.com")
    refreshed = client.get("/settings/ai", headers=headers)
    assert refreshed.status_code == 200
    assert refreshed.json()["ai_access_unlocked"] is True

    rewrite = client.post(
        "/ai-workspace/generate",
        json={"tool": "rewrite", "text": "Hello team.", "tone": "professional", "language": "en"},
        headers=headers,
    )
    assert rewrite.status_code == 200
    assert "tavya-default-key" in rewrite.json()["result"]["rewritten_text"]


def test_byok_lifecycle_test_gating_runtime_invalidation_delete_and_switch(
    client,
    db_session,
    create_authenticated_user,
    monkeypatch,
):
    monkeypatch.setattr(socket, "getaddrinfo", _fake_public_getaddrinfo)
    monkeypatch.setattr(settings, "AZURE_OPENAI_API_KEY", "tavya-default-key")
    monkeypatch.setattr(settings, "AZURE_OPENAI_ENDPOINT", "https://tavya-default.openai.azure.com")
    # This lifecycle test probes all AI endpoints repeatedly across 6 state transitions.
    monkeypatch.setattr(settings, "RATE_LIMIT_AI_MAX", 200)
    monkeypatch.setattr(settings, "RATE_LIMIT_BYOK_ADMIN_MAX", 100)

    user_a, headers_a = create_authenticated_user(name="Alpha", email="alpha.gating@example.com")
    user_b, headers_b = create_authenticated_user(name="Beta", email="beta.gating@example.com")

    note_a, rec_a = _seed_user_resources(db_session, user_id=user_a["id"])
    # Pre-seed an existing chunk to confirm delete/switch never deletes knowledge chunks
    db_session.add(
        KnowledgeChunk(
            user_id=user_a["id"],
            note_id=note_a.id,
            chunk_index=0,
            content="Preserved chunk",
            embedding=[0.1] * 3072,
            embedding_provider="default",
            embedding_model="text-embedding-3-large",
        )
    )
    db_session.commit()

    calls = _install_fake_openai(monkeypatch, failing_keys={"bad-byok-key", "revoked-byok-key"})

    # 1. Saving BYOK credentials alone MUST NOT unlock AI Workspace
    save_resp = client.put(
        "/settings/ai",
        json={
            "use_custom_openai": True,
            "azure_openai_endpoint": "https://alpha-byok.openai.azure.com",
            "azure_openai_api_key": "valid-byok-key",
            "chat_deployment": "alpha-chat",
            "embedding_deployment": "alpha-embed",
        },
        headers=headers_a,
    )
    assert save_resp.status_code == 200
    assert save_resp.json()["mode"] == "custom"
    assert save_resp.json()["ai_access_unlocked"] is False
    assert save_resp.json()["last_test_status"] is None
    _assert_all_ai_endpoints_locked(client, headers_a, note_id=note_a.id, recording_id=rec_a.id)
    assert calls == []

    # 2. Testing unsaved/different form credentials does NOT unlock saved config
    unsaved_test = client.post(
        "/settings/ai/test",
        json={
            "azure_openai_endpoint": "https://alpha-byok.openai.azure.com",
            "azure_openai_api_key": "different-unsaved-key",
            "chat_deployment": "alpha-chat",
            "embedding_deployment": "alpha-embed",
        },
        headers=headers_a,
    )
    assert unsaved_test.status_code == 200
    assert unsaved_test.json()["success"] is True
    assert unsaved_test.json()["tested_source"] == "custom_input"
    assert client.get("/settings/ai", headers=headers_a).json()["ai_access_unlocked"] is False

    # 3. Failing Test Connection on saved credentials keeps locked (last_test_status='invalid')
    client.put(
        "/settings/ai",
        json={
            "use_custom_openai": True,
            "azure_openai_endpoint": "https://alpha-byok.openai.azure.com",
            "azure_openai_api_key": "bad-byok-key",
            "chat_deployment": "alpha-chat",
            "embedding_deployment": "alpha-embed",
        },
        headers=headers_a,
    )
    fail_test = client.post("/settings/ai/test", json={}, headers=headers_a)
    assert fail_test.status_code == 200
    assert fail_test.json()["success"] is False
    assert fail_test.json()["tested_source"] == "saved"
    fail_status = client.get("/settings/ai", headers=headers_a).json()
    assert fail_status["last_test_status"] == "invalid"
    assert fail_status["ai_access_unlocked"] is False
    _assert_all_ai_endpoints_locked(client, headers_a, note_id=note_a.id, recording_id=rec_a.id)

    # 4. Save valid BYOK -> still locked until Test Connection passes for those saved settings
    client.put(
        "/settings/ai",
        json={
            "use_custom_openai": True,
            "azure_openai_endpoint": "https://alpha-byok.openai.azure.com",
            "azure_openai_api_key": "valid-byok-key",
            "chat_deployment": "alpha-chat",
            "embedding_deployment": "alpha-embed",
        },
        headers=headers_a,
    )
    assert client.get("/settings/ai", headers=headers_a).json()["ai_access_unlocked"] is False

    ok_test = client.post("/settings/ai/test", json={}, headers=headers_a)
    assert ok_test.status_code == 200
    assert ok_test.json()["success"] is True
    assert ok_test.json()["tested_source"] == "saved"
    assert client.get("/settings/ai", headers=headers_a).json()["ai_access_unlocked"] is True

    # User B remains locked while User A is unlocked
    assert client.get("/settings/ai", headers=headers_b).json()["ai_access_unlocked"] is False
    assert (
        client.post(
            "/ai-workspace/generate",
            json={"tool": "rewrite", "text": "Blocked for B", "language": "en"},
            headers=headers_b,
        ).status_code
        == 403
    )

    # User A's call uses User A's BYOK credentials
    calls.clear()
    ok_call = client.post(
        "/ai-workspace/generate",
        json={"tool": "rewrite", "text": "Run with BYOK", "tone": "professional", "language": "en"},
        headers=headers_a,
    )
    assert ok_call.status_code == 200
    assert "valid-byok-key" in ok_call.json()["result"]["rewritten_text"]

    # 5. Updating saved endpoint/deployment invalidates verification & locks immediately
    reedit = client.put(
        "/settings/ai",
        json={
            "use_custom_openai": True,
            "azure_openai_endpoint": "https://alpha-byok.openai.azure.com",
            "chat_deployment": "alpha-chat-v2",
            "embedding_deployment": "alpha-embed",
        },
        headers=headers_a,
    )
    assert reedit.status_code == 200
    assert reedit.json()["last_test_status"] is None
    assert reedit.json()["ai_access_unlocked"] is False
    _assert_all_ai_endpoints_locked(client, headers_a, note_id=note_a.id, recording_id=rec_a.id)

    # Re-verify, then simulate key becoming revoked at runtime -> marks invalid & locks without fallback
    assert client.post("/settings/ai/test", json={}, headers=headers_a).json()["success"] is True
    row_a = db_session.query(UserAIConfig).filter(UserAIConfig.user_id == user_a["id"]).one()
    from app.core.encryption import encrypt_api_key

    row_a.encrypted_api_key = encrypt_api_key("revoked-byok-key", user_id=user_a["id"])
    db_session.commit()

    calls.clear()
    revoked_call = client.post(
        "/ai-workspace/generate",
        json={"tool": "rewrite", "text": "Should fail 502", "tone": "professional", "language": "en"},
        headers=headers_a,
    )
    assert revoked_call.status_code == 502
    assert calls[0]["api_key"] == "revoked-byok-key"
    assert client.get("/settings/ai", headers=headers_a).json()["ai_access_unlocked"] is False
    assert (
        client.post(
            "/ai-workspace/generate",
            json={"tool": "rewrite", "text": "Now locked 403", "tone": "professional", "language": "en"},
            headers=headers_a,
        ).status_code
        == 403
    )

    # 6. Switching from invalid/locked BYOK -> Tavya Default restores access & keeps saved BYOK credentials/chunks
    to_default = client.patch("/settings/ai/mode", json={"mode": "default"}, headers=headers_a)
    assert to_default.status_code == 200
    assert to_default.json()["mode"] == "default"
    assert to_default.json()["ai_access_unlocked"] is True
    assert to_default.json()["has_custom_config"] is True

    calls.clear()
    default_call = client.post(
        "/ai-workspace/generate",
        json={"tool": "rewrite", "text": "Back on default", "tone": "professional", "language": "en"},
        headers=headers_a,
    )
    assert default_call.status_code == 200
    assert "tavya-default-key" in default_call.json()["result"]["rewritten_text"]

    # 7. Deleting BYOK locks AI Workspace ('unset') and preserves notes & chunks
    deleted = client.delete("/settings/ai", headers=headers_a)
    assert deleted.status_code == 200
    assert deleted.json()["mode"] == "unset"
    assert deleted.json()["ai_access_unlocked"] is False
    assert deleted.json()["has_custom_config"] is False
    _assert_all_ai_endpoints_locked(client, headers_a, note_id=note_a.id, recording_id=rec_a.id)
    assert (
        db_session.query(KnowledgeChunk)
        .filter(KnowledgeChunk.note_id == note_a.id)
        .count()
    ) == 1


def test_transcription_worker_byok_error_handling(
    client,
    db_session,
    create_authenticated_user,
    monkeypatch,
):
    from openai import APITimeoutError
    from app.core.encryption import encrypt_api_key
    from app.worker.transcription_worker import _index_completed_transcript

    monkeypatch.setattr(socket, "getaddrinfo", _fake_public_getaddrinfo)
    monkeypatch.setattr(settings, "AZURE_OPENAI_API_KEY", "tavya-default-key")
    monkeypatch.setattr(settings, "AZURE_OPENAI_ENDPOINT", "https://tavya-default.openai.azure.com")
    # This lifecycle test probes all AI endpoints repeatedly across 6 state transitions.
    monkeypatch.setattr(settings, "RATE_LIMIT_AI_MAX", 200)
    monkeypatch.setattr(settings, "RATE_LIMIT_BYOK_ADMIN_MAX", 100)

    user, headers = create_authenticated_user(name="Worker User", email="worker.byok@example.com")
    _, rec = _seed_user_resources(db_session, user_id=user["id"])

    _install_fake_openai(monkeypatch)
    assert client.put(
        "/settings/ai",
        json={
            "use_custom_openai": True,
            "azure_openai_endpoint": "https://worker-byok.openai.azure.com",
            "azure_openai_api_key": "worker-valid-key",
            "chat_deployment": "worker-chat",
            "embedding_deployment": "worker-embed",
        },
        headers=headers,
    ).status_code == 200
    assert client.post("/settings/ai/test", json={}, headers=headers).json()["success"] is True

    # 1. Transient timeout or 5xx during background indexing must NOT invalidate BYOK
    class _TransientOrAuthOpenAI:
        current_mode = "timeout"

        def __init__(self, *, api_key, base_url, **kwargs):
            self.api_key = api_key
            self.base_url = base_url
            self.embeddings = type(
                "Emb",
                (),
                {"create": self._embeddings_create},
            )()

        def _embeddings_create(self, **kwargs):
            req = httpx.Request("POST", f"{self.base_url}embeddings")
            if self.current_mode == "timeout":
                raise APITimeoutError(request=req)
            if self.current_mode == "503":
                raise APIStatusError(
                    "Service unavailable",
                    response=httpx.Response(503, request=req),
                    body=None,
                )
            raise APIStatusError(
                "Unauthorized",
                response=httpx.Response(401, request=req),
                body=None,
            )

        def close(self):
            pass

    monkeypatch.setattr(azure_openai_service, "OpenAI", _TransientOrAuthOpenAI)

    for transient_mode in ("timeout", "503"):
        _TransientOrAuthOpenAI.current_mode = transient_mode
        _index_completed_transcript(rec.id)
        db_session.expire_all()
        cfg_resp = client.get("/settings/ai", headers=headers).json()
        assert cfg_resp["last_test_status"] == "valid"
        assert cfg_resp["ai_access_unlocked"] is True

    # 2. Auth/deployment error (401/403/404) invalidates BYOK and never falls back to default
    _TransientOrAuthOpenAI.current_mode = "401"
    _index_completed_transcript(rec.id)
    db_session.expire_all()

    row = db_session.query(UserAIConfig).filter(UserAIConfig.user_id == user["id"]).one()
    row.encrypted_api_key = encrypt_api_key("worker-valid-key", user_id=user["id"])
    db_session.commit()

    locked_status = client.get("/settings/ai", headers=headers).json()
    assert locked_status["last_test_status"] == "invalid"
    assert locked_status["ai_access_unlocked"] is False
