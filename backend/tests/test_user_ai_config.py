"""Unit, security, SSRF, and API tests for Stage 1 BYOK foundation."""

import base64
from datetime import datetime, timezone
import json
import os
import socket

import httpx
from openai import APIStatusError
import pytest

from app.core.ai_endpoint_validation import (
    EndpointValidationError,
    validate_azure_openai_endpoint,
    verify_endpoint_public_dns,
)
from app.core.config import settings
from app.core.encryption import (
    CredentialDecryptionError,
    EncryptionConfigError,
    decrypt_api_key,
    encrypt_api_key,
    format_masked_api_key,
)
from app.models.knowledge_chunk import KnowledgeChunk
from app.models.recording import Recording
from app.models.transcription import Transcription
from app.models.user_ai_config import UserAIConfig
from app.services import ai_config_service, azure_openai_service
from app.services.ai_errors import AIWorkspaceLockedError, UserAIConfigError


_REAL_GETADDRINFO = socket.getaddrinfo


def _fake_public_getaddrinfo(host, port, *args, **kwargs):
    if isinstance(host, str) and (host.endswith(".azure.com") or host.endswith(".azure.us")):
        return [(socket.AF_INET, socket.SOCK_STREAM, 6, "", ("20.62.128.10", 443))]
    return _REAL_GETADDRINFO(host, port, *args, **kwargs)


# ---------------------------------------------------------------------
# 1. Encryption tests (AES-256-GCM + fail-closed)
# ---------------------------------------------------------------------


def test_encrypt_decrypt_roundtrip_hex_and_base64_keys(monkeypatch):
    raw_secret = "sk-byok-example-secret-9876"

    # Hex 32-byte key
    monkeypatch.setattr(
        settings,
        "AI_CREDENTIALS_ENCRYPTION_KEY",
        "ab" * 32,
    )
    token1 = encrypt_api_key(raw_secret, user_id=42)
    token2 = encrypt_api_key(raw_secret, user_id=42)

    assert token1.startswith("v1:")
    assert raw_secret not in token1
    assert token1 != token2  # fresh random nonce per encryption
    assert decrypt_api_key(token1, user_id=42) == raw_secret

    # URL-safe base64 32-byte key
    b64_key = base64.urlsafe_b64encode(os.urandom(32)).decode("ascii")
    monkeypatch.setattr(settings, "AI_CREDENTIALS_ENCRYPTION_KEY", b64_key)
    token3 = encrypt_api_key(raw_secret, user_id=7)
    assert decrypt_api_key(token3, user_id=7) == raw_secret


def test_decrypt_rejects_wrong_user_aad_and_tampering(monkeypatch):
    monkeypatch.setattr(settings, "AI_CREDENTIALS_ENCRYPTION_KEY", "cd" * 32)
    token = encrypt_api_key("my-private-azure-key", user_id=101)

    with pytest.raises(CredentialDecryptionError):
        decrypt_api_key(token, user_id=202)

    tampered = token[:-4] + ("AAAA" if not token.endswith("AAAA") else "BBBB")
    with pytest.raises(CredentialDecryptionError):
        decrypt_api_key(tampered, user_id=101)


@pytest.mark.parametrize("bad_key", [None, "", "   ", "too-short", "zz" * 32])
def test_encryption_fails_closed_without_valid_master_key(monkeypatch, bad_key):
    monkeypatch.setattr(settings, "AI_CREDENTIALS_ENCRYPTION_KEY", bad_key)
    with pytest.raises(EncryptionConfigError):
        encrypt_api_key("secret-key-value", user_id=1)


def test_format_masked_api_key():
    assert format_masked_api_key("9876") == "••••••••9876"
    assert format_masked_api_key(None) is None


# ---------------------------------------------------------------------
# 2. Endpoint validation & SSRF protection
# ---------------------------------------------------------------------


@pytest.mark.parametrize(
    ("raw_url", "expected"),
    [
        ("https://my-resource.openai.azure.com", "https://my-resource.openai.azure.com"),
        ("https://My-Resource.openai.azure.com/", "https://my-resource.openai.azure.com"),
        (
            "https://my-ai.cognitiveservices.azure.com/openai/v1/",
            "https://my-ai.cognitiveservices.azure.com",
        ),
        (
            "https://hub-01.services.ai.azure.com/openai/v1",
            "https://hub-01.services.ai.azure.com",
        ),
    ],
)
def test_valid_azure_openai_endpoints_normalize(raw_url, expected):
    assert validate_azure_openai_endpoint(raw_url) == expected


@pytest.mark.parametrize(
    "bad_url",
    [
        "http://my-resource.openai.azure.com",
        "https://169.254.169.254",
        "https://127.0.0.1",
        "https://localhost",
        "https://evil.com",
        "https://my-resource.openai.azure.com.evil.com",
        "https://sub.my-resource.openai.azure.com",
        "https://user:pass@my-resource.openai.azure.com",
        "https://my-resource.openai.azure.com:8443",
        "https://my-resource.openai.azure.com/metadata/identity",
        "https://my-resource.openai.azure.com?foo=bar",
        "https://my-resource.openai.azure.com#frag",
    ],
)
def test_invalid_or_ssrf_endpoints_rejected(bad_url):
    with pytest.raises(EndpointValidationError):
        validate_azure_openai_endpoint(bad_url)


@pytest.mark.parametrize(
    "internal_ip",
    ["127.0.0.1", "169.254.169.254", "10.0.0.8", "172.16.1.5", "192.168.1.10", "::1"],
)
def test_dns_resolving_to_internal_ip_is_blocked(monkeypatch, internal_ip):
    def fake_getaddrinfo(host, port, *args, **kwargs):
        if isinstance(host, str) and (host.endswith(".azure.com") or host.endswith(".azure.us")):
            family = socket.AF_INET6 if ":" in internal_ip else socket.AF_INET
            return [(family, socket.SOCK_STREAM, 6, "", (internal_ip, 443))]
        return _REAL_GETADDRINFO(host, port, *args, **kwargs)

    monkeypatch.setattr(socket, "getaddrinfo", fake_getaddrinfo)

    with pytest.raises(EndpointValidationError, match="blocked internal or private IP"):
        verify_endpoint_public_dns(
            "https://my-resource.openai.azure.com",
            require_resolution=True,
        )


# ---------------------------------------------------------------------
# 3. Credential resolver & strict no-fallback behavior
# ---------------------------------------------------------------------


def test_resolver_isolates_users_and_never_falls_back(
    db_session,
    authenticated_user,
    second_authenticated_user,
    monkeypatch,
):
    user1, _ = authenticated_user
    user2, _ = second_authenticated_user

    monkeypatch.setattr(settings, "AZURE_OPENAI_API_KEY", "tavya-default-key")
    monkeypatch.setattr(
        settings,
        "AZURE_OPENAI_ENDPOINT",
        "https://tavya-default.openai.azure.com",
    )

    # Unselected user is locked by default
    with pytest.raises(AIWorkspaceLockedError):
        ai_config_service.resolve_user_openai_config(db_session, user1["id"])

    # Selecting default unlocks immediately when server defaults are configured
    ai_config_service.update_user_ai_mode(db_session, user_id=user1["id"], mode="default")
    ai_config_service.update_user_ai_mode(db_session, user_id=user2["id"], mode="default")

    resolved1 = ai_config_service.resolve_user_openai_config(db_session, user1["id"])
    assert resolved1.source == "default"
    assert resolved1.api_key == "tavya-default-key"

    # Save verified custom config for user1
    cfg1 = (
        db_session.query(UserAIConfig)
        .filter(UserAIConfig.user_id == user1["id"])
        .one()
    )
    cfg1.selected_provider = "custom"
    cfg1.use_custom_openai = True
    cfg1.azure_openai_endpoint = "https://user1-res.openai.azure.com"
    cfg1.encrypted_api_key = encrypt_api_key("user1-secret-key", user_id=user1["id"])
    cfg1.api_key_last4 = "tkey"
    cfg1.chat_deployment = "user1-gpt41"
    cfg1.embedding_deployment = "user1-embed-large"
    cfg1.last_test_status = "valid"
    db_session.commit()

    custom1 = ai_config_service.resolve_user_openai_config(db_session, user1["id"])
    assert custom1.source == "custom"
    assert custom1.api_key == "user1-secret-key"
    assert custom1.endpoint == "https://user1-res.openai.azure.com"
    assert custom1.chat_deployment == "user1-gpt41"
    assert custom1.embedding_deployment == "user1-embed-large"

    # User2 remains strictly on default
    resolved2 = ai_config_service.resolve_user_openai_config(db_session, user2["id"])
    assert resolved2.source == "default"
    assert resolved2.api_key == "tavya-default-key"

    # If encryption key breaks or config is corrupted, NEVER fall back to Tavya default!
    monkeypatch.setattr(settings, "AI_CREDENTIALS_ENCRYPTION_KEY", "")
    with pytest.raises(UserAIConfigError):
        ai_config_service.resolve_user_openai_config(db_session, user1["id"])


# ---------------------------------------------------------------------
# 4. API endpoints: GET / PUT / PATCH / POST test / DELETE
# ---------------------------------------------------------------------


def test_settings_ai_requires_authentication(client):
    assert client.get("/settings/ai").status_code == 401
    assert client.put("/settings/ai", json={}).status_code == 401
    assert client.patch("/settings/ai/mode", json={"use_custom_openai": False}).status_code == 401
    assert client.post("/settings/ai/test", json={}).status_code == 401
    assert client.delete("/settings/ai").status_code == 401


def test_settings_ai_crud_masking_and_mode_switch(
    client,
    db_session,
    authenticated_user,
    second_authenticated_user,
    monkeypatch,
):
    monkeypatch.setattr(socket, "getaddrinfo", _fake_public_getaddrinfo)

    user1, headers1 = authenticated_user
    _, headers2 = second_authenticated_user

    # Initial GET returns unset (locked) mode and suggestions
    init_resp = client.get("/settings/ai", headers=headers1)
    assert init_resp.status_code == 200
    init_data = init_resp.json()
    assert init_data["mode"] == "unset"
    assert init_data["selected_provider"] is None
    assert init_data["ai_access_unlocked"] is False
    assert init_data["ai_lock_reason"]
    assert init_data["use_custom_openai"] is False
    assert init_data["has_custom_config"] is False
    assert init_data["masked_api_key"] is None
    assert init_data["default_suggestions"] == {
        "chat_deployment": "gpt-4.1-mini",
        "embedding_deployment": "text-embedding-3-large",
    }

    # Cannot switch to BYOK mode before saving complete config
    bad_mode = client.patch(
        "/settings/ai/mode",
        json={"use_custom_openai": True},
        headers=headers1,
    )
    assert bad_mode.status_code == 422

    # Save custom BYOK config
    secret_key = "azure-byok-secret-value-4321"
    save_resp = client.put(
        "/settings/ai",
        json={
            "use_custom_openai": True,
            "azure_openai_endpoint": "https://user-one.openai.azure.com/",
            "azure_openai_api_key": secret_key,
            "chat_deployment": "gpt-4.1-mini",
            "embedding_deployment": "text-embedding-3-large",
        },
        headers=headers1,
    )
    assert save_resp.status_code == 200
    saved = save_resp.json()
    assert saved["mode"] == "custom"
    assert saved["use_custom_openai"] is True
    assert saved["has_custom_config"] is True
    assert saved["has_saved_api_key"] is True
    assert saved["azure_openai_endpoint"] == "https://user-one.openai.azure.com"
    assert saved["masked_api_key"] == "••••••••4321"
    assert secret_key not in json.dumps(saved)

    # DB stores ciphertext only, never plaintext
    db_row = (
        db_session.query(UserAIConfig)
        .filter(UserAIConfig.user_id == user1["id"])
        .first()
    )
    assert db_row is not None
    assert db_row.encrypted_api_key is not None
    assert db_row.encrypted_api_key.startswith("v1:")
    assert secret_key not in db_row.encrypted_api_key

    # User2 remains isolated and still sees default empty state
    u2_resp = client.get("/settings/ai", headers=headers2)
    assert u2_resp.status_code == 200
    assert u2_resp.json()["has_custom_config"] is False
    assert u2_resp.json()["masked_api_key"] is None

    # Update endpoint/deployments without re-sending API key
    update_resp = client.put(
        "/settings/ai",
        json={
            "use_custom_openai": True,
            "azure_openai_endpoint": "https://user-one-new.cognitiveservices.azure.com",
            "chat_deployment": "gpt-4.1-custom",
            "embedding_deployment": "text-embedding-3-large",
        },
        headers=headers1,
    )
    assert update_resp.status_code == 200
    assert update_resp.json()["masked_api_key"] == "••••••••4321"
    assert update_resp.json()["chat_deployment"] == "gpt-4.1-custom"

    # Toggle back to Tavya default while keeping saved config
    default_mode = client.patch(
        "/settings/ai/mode",
        json={"use_custom_openai": False},
        headers=headers1,
    )
    assert default_mode.status_code == 200
    assert default_mode.json()["mode"] == "default"
    assert default_mode.json()["has_custom_config"] is True

    # Delete removes saved config and locks AI Workspace (unset, never auto-fallback)
    del_resp = client.delete("/settings/ai", headers=headers1)
    assert del_resp.status_code == 200
    assert del_resp.json()["mode"] == "unset"
    assert del_resp.json()["ai_access_unlocked"] is False
    assert del_resp.json()["has_custom_config"] is False
    assert del_resp.json()["masked_api_key"] is None


def test_put_rejects_save_when_encryption_key_missing(
    client,
    db_session,
    authenticated_user,
    monkeypatch,
):
    user1, headers1 = authenticated_user
    monkeypatch.setattr(socket, "getaddrinfo", _fake_public_getaddrinfo)
    monkeypatch.setattr(settings, "AI_CREDENTIALS_ENCRYPTION_KEY", None)

    resp = client.put(
        "/settings/ai",
        json={
            "use_custom_openai": True,
            "azure_openai_endpoint": "https://user-one.openai.azure.com",
            "azure_openai_api_key": "should-never-store-plaintext",
            "chat_deployment": "gpt-4.1-mini",
            "embedding_deployment": "text-embedding-3-large",
        },
        headers=headers1,
    )
    assert resp.status_code == 503
    assert (
        db_session.query(UserAIConfig)
        .filter(UserAIConfig.user_id == user1["id"])
        .first()
        is None
    )


def test_connection_test_checks_responses_api_and_3072_embedding(
    client,
    authenticated_user,
    monkeypatch,
):
    _, headers = authenticated_user
    monkeypatch.setattr(socket, "getaddrinfo", _fake_public_getaddrinfo)

    captured_calls = {}

    class FakeResponses:
        def create(self, **kwargs):
            captured_calls["responses_kwargs"] = kwargs
            return type("Resp", (), {"output_text": '{"status": "ok"}'})()

    class FakeEmbeddings:
        def create(self, **kwargs):
            captured_calls["embeddings_kwargs"] = kwargs
            return type(
                "EmbResp",
                (),
                {"data": [type("Item", (), {"embedding": [0.1] * 3072})()]},
            )()

    class FakeOpenAIClient:
        def __init__(self, **kwargs):
            captured_calls["client_kwargs"] = kwargs
            self.responses = FakeResponses()
            self.embeddings = FakeEmbeddings()

        def close(self):
            captured_calls["closed"] = True

    monkeypatch.setattr(azure_openai_service, "OpenAI", FakeOpenAIClient)

    # Save first, then test saved config without re-submitting key
    save_resp = client.put(
        "/settings/ai",
        json={
            "use_custom_openai": True,
            "azure_openai_endpoint": "https://test-byok.openai.azure.com",
            "azure_openai_api_key": "custom-test-key-8899",
            "chat_deployment": "my-gpt41",
            "embedding_deployment": "my-embed-large",
        },
        headers=headers,
    )
    assert save_resp.status_code == 200

    test_resp = client.post("/settings/ai/test", json={}, headers=headers)
    assert test_resp.status_code == 200
    body = test_resp.json()
    assert body["success"] is True
    assert body["tested_source"] == "saved"
    assert body["chat_ok"] is True
    assert body["responses_api_ok"] is True
    assert body["structured_output_ok"] is True
    assert body["embedding_ok"] is True
    assert body["embedding_dimensions"] == 3072
    assert captured_calls["client_kwargs"]["api_key"] == "custom-test-key-8899"
    assert captured_calls["responses_kwargs"]["text"]["format"]["strict"] is True
    assert captured_calls["closed"] is True

    # GET reflects last_test_status == "valid"
    status_resp = client.get("/settings/ai", headers=headers)
    assert status_resp.status_code == 200
    assert status_resp.json()["last_test_status"] == "valid"


def test_connection_test_fails_on_wrong_embedding_dimensions_and_auth_error(
    client,
    authenticated_user,
    monkeypatch,
):
    _, headers = authenticated_user
    monkeypatch.setattr(socket, "getaddrinfo", _fake_public_getaddrinfo)

    # Case 1: Chat succeeds, embedding returns 1536 dims instead of 3072
    class WrongDimClient:
        def __init__(self, **kwargs):
            self.responses = type(
                "R",
                (),
                {
                    "create": staticmethod(
                        lambda **kw: type("Resp", (), {"output_text": '{"status": "ok"}'})()
                    )
                },
            )()
            self.embeddings = type(
                "E",
                (),
                {
                    "create": staticmethod(
                        lambda **kw: type(
                            "EmbResp",
                            (),
                            {"data": [type("Item", (), {"embedding": [0.1] * 1536})()]},
                        )()
                    )
                },
            )()

        def close(self):
            pass

    monkeypatch.setattr(azure_openai_service, "OpenAI", WrongDimClient)

    dim_resp = client.post(
        "/settings/ai/test",
        json={
            "azure_openai_endpoint": "https://dim-check.openai.azure.com",
            "azure_openai_api_key": "raw-test-key",
            "chat_deployment": "gpt-4.1-mini",
            "embedding_deployment": "text-embedding-3-small",
        },
        headers=headers,
    )
    assert dim_resp.status_code == 200
    dim_data = dim_resp.json()
    assert dim_data["success"] is False
    assert dim_data["chat_ok"] is True
    assert dim_data["embedding_ok"] is False
    assert dim_data["embedding_dimensions"] == 1536
    assert "3072" in dim_data["message"]

    # Case 2: 401 authentication failure never exposes secret key and fails cleanly
    class AuthFailClient:
        def __init__(self, **kwargs):
            def fail_chat(**kw):
                req = httpx.Request("POST", "https://auth-fail.openai.azure.com/openai/v1/responses")
                raise APIStatusError(
                    "Invalid subscription key",
                    response=httpx.Response(401, request=req),
                    body=None,
                )

            self.responses = type("R", (), {"create": staticmethod(fail_chat)})()
            self.embeddings = type("E", (), {"create": staticmethod(fail_chat)})()

        def close(self):
            pass

    monkeypatch.setattr(azure_openai_service, "OpenAI", AuthFailClient)

    secret_phrase = "super-secret-do-not-leak-0001"
    auth_resp = client.post(
        "/settings/ai/test",
        json={
            "azure_openai_endpoint": "https://auth-fail.openai.azure.com",
            "azure_openai_api_key": secret_phrase,
            "chat_deployment": "gpt-4.1-mini",
            "embedding_deployment": "text-embedding-3-large",
        },
        headers=headers,
    )
    assert auth_resp.status_code == 200
    auth_data = auth_resp.json()
    assert auth_data["success"] is False
    assert auth_data["chat_ok"] is False
    assert secret_phrase not in auth_data["message"]


def test_embedding_compatibility_status_tracks_outdated_chunks_and_failed_transcripts(
    client,
    db_session,
    authenticated_user,
    monkeypatch,
):
    user, headers = authenticated_user
    monkeypatch.setattr(socket, "getaddrinfo", _fake_public_getaddrinfo)

    # Seed legacy default chunk + failed transcript indexing row
    rec = Recording(
        user_id=user["id"],
        title="Worker Index Fail",
        file_path="/virtual/test/audio.wav",
        duration=10.0,
        source="uploaded",
        created_at=datetime.now(timezone.utc),
    )
    db_session.add(rec)
    db_session.flush()

    tx = Transcription(
        recording_id=rec.id,
        status="completed",
        indexing_status="failed",
        indexing_error="Custom key failed",
        indexing_attempts=1,
    )
    db_session.add(tx)
    db_session.flush()

    from app.models.note import Note

    note = Note(user_id=user["id"], title="Seed Note", content="Hello")
    db_session.add(note)
    db_session.flush()

    db_session.add(
        KnowledgeChunk(
            user_id=user["id"],
            note_id=note.id,
            chunk_index=0,
            content="Hello",
            embedding=[0.01] * 3072,
            embedding_provider="default",
            embedding_model=None,
            embedding_profile_hash=None,
        )
    )
    db_session.commit()

    # Select default mode -> legacy chunk matches and failed transcript count is 1
    mode_resp = client.patch("/settings/ai/mode", json={"mode": "default"}, headers=headers)
    assert mode_resp.status_code == 200
    default_status = mode_resp.json()["embedding_status"]
    assert default_status["total_chunks"] == 1
    assert default_status["matching_chunks"] == 1
    assert default_status["outdated_chunks"] == 0
    assert default_status["needs_reindex"] is False
    assert default_status["failed_transcripts_count"] == 1

    # Switch user to custom BYOK -> legacy chunk is flagged outdated
    put_resp = client.put(
        "/settings/ai",
        json={
            "use_custom_openai": True,
            "azure_openai_endpoint": "https://user-custom.openai.azure.com",
            "azure_openai_api_key": "user-custom-key-1234",
            "chat_deployment": "gpt-4.1-mini",
            "embedding_deployment": "text-embedding-3-large",
        },
        headers=headers,
    )
    assert put_resp.status_code == 200
    custom_status = put_resp.json()["embedding_status"]
    assert custom_status["current_provider"] == "custom"
    assert custom_status["total_chunks"] == 1
    assert custom_status["matching_chunks"] == 0
    assert custom_status["outdated_chunks"] == 1
    assert custom_status["needs_reindex"] is True
