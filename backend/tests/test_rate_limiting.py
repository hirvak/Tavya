"""Tests for PostgreSQL-backed distributed rate limiting (ISSUE-04)."""

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import threading
from types import SimpleNamespace

from sqlalchemy.exc import OperationalError

from app.core import rate_limit
from app.core.config import settings
from app.models.rate_limit_bucket import RateLimitBucket
from app.models.user_ai_config import UserAIConfig
from app.services import embedding_service, knowledge_service


def test_rate_limit_concurrent_requests_enforces_exact_cap(client, monkeypatch):
    """Atomic PostgreSQL counters allow exactly max_requests under concurrent threads."""
    monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", True)
    monkeypatch.setattr(settings, "RATE_LIMIT_AUTH_LOGIN_MAX", 4)
    monkeypatch.setattr(settings, "RATE_LIMIT_AUTH_LOGIN_WINDOW_SECONDS", 60)

    worker_count = 8
    barrier = threading.Barrier(worker_count)

    def _attempt_login(_idx: int):
        barrier.wait(timeout=5)
        return client.post(
            "/auth/login",
            data={"username": "nobody@example.com", "password": "wrong-password"},
        )

    with ThreadPoolExecutor(max_workers=worker_count) as pool:
        responses = list(pool.map(_attempt_login, range(worker_count)))

    status_codes = [resp.status_code for resp in responses]
    assert status_codes.count(401) == 4
    assert status_codes.count(429) == 4

    throttled = [resp for resp in responses if resp.status_code == 429]
    for resp in throttled:
        assert int(resp.headers["Retry-After"]) >= 1
        assert resp.headers["X-RateLimit-Limit"] == "4"
        assert resp.headers["X-RateLimit-Remaining"] == "0"
        assert int(resp.headers["X-RateLimit-Reset"]) > 0
        assert "Too many requests" in resp.json()["detail"]


def test_rate_limit_window_expiry_resets_quota(client, db_session, monkeypatch):
    """Expired PostgreSQL buckets reset cleanly to count=1 on the next request."""
    monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", True)
    monkeypatch.setattr(settings, "RATE_LIMIT_AUTH_LOGIN_MAX", 2)
    monkeypatch.setattr(settings, "RATE_LIMIT_AUTH_LOGIN_WINDOW_SECONDS", 60)

    for _ in range(2):
        resp = client.post(
            "/auth/login",
            data={"username": "nobody@example.com", "password": "bad"},
        )
        assert resp.status_code == 401

    blocked = client.post(
        "/auth/login",
        data={"username": "nobody@example.com", "password": "bad"},
    )
    assert blocked.status_code == 429

    bucket = db_session.query(RateLimitBucket).one()
    bucket.window_reset_at = datetime.now(timezone.utc) - timedelta(seconds=5)
    db_session.commit()

    after_reset = client.post(
        "/auth/login",
        data={"username": "nobody@example.com", "password": "bad"},
    )
    assert after_reset.status_code == 401

    db_session.refresh(bucket)
    assert bucket.request_count == 1


def test_extract_client_ip_and_proxy_spoofing_protection(client, monkeypatch):
    """X-Forwarded-For is ignored when TRUSTED_PROXY_COUNT=0 and read right-to-left otherwise."""
    monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", True)
    monkeypatch.setattr(settings, "RATE_LIMIT_AUTH_LOGIN_MAX", 2)
    monkeypatch.setattr(settings, "RATE_LIMIT_AUTH_LOGIN_WINDOW_SECONDS", 60)
    monkeypatch.setattr(settings, "TRUSTED_PROXY_COUNT", 0)

    spoof_req = SimpleNamespace(
        client=SimpleNamespace(host="203.0.113.9"),
        headers={"x-forwarded-for": "198.51.100.1, 198.51.100.2"},
    )
    assert rate_limit.extract_client_ip(spoof_req) == "203.0.113.9"

    # Alternating X-Forwarded-For headers must NOT bypass local/untrusted limits.
    for fake_ip in ("1.1.1.1", "2.2.2.2"):
        r = client.post(
            "/auth/login",
            data={"username": "nobody@example.com", "password": "bad"},
            headers={"X-Forwarded-For": fake_ip},
        )
        assert r.status_code == 401

    bypass_attempt = client.post(
        "/auth/login",
        data={"username": "nobody@example.com", "password": "bad"},
        headers={"X-Forwarded-For": "3.3.3.3"},
    )
    assert bypass_attempt.status_code == 429

    # With 1 trusted reverse proxy (e.g. Azure Container Apps ingress),
    # rightmost hop is the real client IP while leftmost spoofed hops cannot evade limits.
    monkeypatch.setattr(settings, "TRUSTED_PROXY_COUNT", 1)
    proxied_req = SimpleNamespace(
        client=SimpleNamespace(host="10.0.0.5"),
        headers={"x-forwarded-for": "9.9.9.9, 198.51.100.44"},
    )
    assert rate_limit.extract_client_ip(proxied_req) == "198.51.100.44"

    for spoofed_left in ("8.8.8.8", "4.4.4.4"):
        resp = client.post(
            "/auth/login",
            data={"username": "nobody@example.com", "password": "bad"},
            headers={"X-Forwarded-For": f"{spoofed_left}, 198.51.100.77"},
        )
        assert resp.status_code == 401

    blocked_same_client = client.post(
        "/auth/login",
        data={"username": "nobody@example.com", "password": "bad"},
        headers={"X-Forwarded-For": "7.7.7.7, 198.51.100.77"},
    )
    assert blocked_same_client.status_code == 429

    # Another real client IP behind the trusted proxy retains its own independent quota.
    other_client = client.post(
        "/auth/login",
        data={"username": "nobody@example.com", "password": "bad"},
        headers={"X-Forwarded-For": "198.51.100.88"},
    )
    assert other_client.status_code == 401


def test_rate_limit_per_user_isolation(client, create_authenticated_user, db_session, monkeypatch):
    """Rate limits on authenticated AI endpoints are isolated per user_id."""
    monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", True)
    monkeypatch.setattr(settings, "RATE_LIMIT_AI_MAX", 2)
    monkeypatch.setattr(settings, "RATE_LIMIT_AI_WINDOW_SECONDS", 60)
    monkeypatch.setattr(settings, "AZURE_OPENAI_API_KEY", "test-key")
    monkeypatch.setattr(settings, "AZURE_OPENAI_ENDPOINT", "https://test.openai.azure.com")
    monkeypatch.setattr(settings, "AZURE_OPENAI_CHAT_DEPLOYMENT", "gpt-4.1-mini")
    monkeypatch.setattr(settings, "AZURE_OPENAI_EMBEDDING_DEPLOYMENT", "text-embedding-3-large")

    user_a, headers_a = create_authenticated_user(email="rl.user.a@example.com")
    user_b, headers_b = create_authenticated_user(email="rl.user.b@example.com")
    db_session.add_all(
        [
            UserAIConfig(user_id=user_a["id"], selected_provider="default", use_custom_openai=False),
            UserAIConfig(user_id=user_b["id"], selected_provider="default", use_custom_openai=False),
        ]
    )
    db_session.commit()

    monkeypatch.setattr(embedding_service, "generate_embedding", lambda _text: [0.01] * 3072)
    monkeypatch.setattr(knowledge_service, "generate_embedding", lambda _text: [0.01] * 3072)

    for _ in range(2):
        ok_a = client.get("/search/semantic", params={"q": "hello"}, headers=headers_a)
        assert ok_a.status_code == 200

    blocked_a = client.get("/search/semantic", params={"q": "hello"}, headers=headers_a)
    assert blocked_a.status_code == 429

    ok_b = client.get("/search/semantic", params={"q": "hello"}, headers=headers_b)
    assert ok_b.status_code == 200


def test_rate_limit_storage_failure_fails_closed_without_leaking_db_details(client, monkeypatch):
    """Database storage errors trigger fail-closed 503 while /health/live stays up."""
    monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", True)

    closed_rate_sessions = []
    real_session_cls = rate_limit.Session

    def _tracked_session(*args, **kwargs):
        sess = real_session_cls(*args, **kwargs)
        orig_close = sess.close

        def _tracked_close():
            closed_rate_sessions.append(sess)
            return orig_close()

        sess.close = _tracked_close
        return sess

    def _broken_execute(*_args, **_kwargs):
        raise OperationalError(
            "SELECT rate_limit_buckets failed postgresql://user:supersecret@db:5433/voicenote",
            {},
            Exception("psycopg2 connection refused"),
        )

    monkeypatch.setattr(rate_limit, "Session", _tracked_session)
    monkeypatch.setattr(real_session_cls, "execute", _broken_execute)

    resp = client.post(
        "/auth/login",
        data={"username": "nobody@example.com", "password": "bad"},
    )
    assert resp.status_code == 503
    assert len(closed_rate_sessions) == 1
    detail = resp.json()["detail"]
    assert detail == "Service temporarily unavailable. Please try again."
    assert "postgresql" not in detail.lower()
    assert "supersecret" not in detail.lower()
    assert "psycopg2" not in detail.lower()

    assert client.get("/health/live").status_code == 200


def test_ai_gating_and_deactivated_user_checks_preserved_under_rate_limiting(
    client, authenticated_user, db_session, monkeypatch
):
    """Unconfigured users still receive AI gating 403 and deactivated users receive 403."""
    monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", True)
    user, headers = authenticated_user

    # User has 'unset' AI provider -> 403 AI access gating preserved on AI route.
    gated = client.get("/search/semantic", params={"q": "hello"}, headers=headers)
    assert gated.status_code == 403
    assert (
        gated.json()["detail"]
        == "Select an AI provider (Tavya Default AI or your own verified Azure OpenAI key) in Settings to unlock AI Workspace."
    )

    # Deactivated account -> 403 'Account is deactivated'.
    from app.models.user import User

    db_user = db_session.query(User).filter(User.id == user["id"]).one()
    db_user.is_active = False
    db_session.commit()

    deactivated = client.get("/auth/me", headers=headers)
    assert deactivated.status_code == 403
    assert deactivated.json()["detail"] == "Account is deactivated"


def test_rate_limit_applies_to_transcription_retry_and_byok_save_without_blocking_recovery(
    client, authenticated_user, db_session, monkeypatch
):
    """PUT /settings/ai and /transcription/retry are throttled while mode switch/delete remain open."""
    from app.models.recording import Recording
    from app.models.transcription import Transcription

    monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", True)
    monkeypatch.setattr(settings, "RATE_LIMIT_BYOK_ADMIN_MAX", 2)
    monkeypatch.setattr(settings, "RATE_LIMIT_BYOK_ADMIN_WINDOW_SECONDS", 300)
    monkeypatch.setattr(
        settings,
        "AI_CREDENTIALS_ENCRYPTION_KEY",
        "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
    )

    user, headers = authenticated_user

    payload = {
        "use_custom_openai": True,
        "azure_openai_endpoint": "https://save-limit.openai.azure.com",
        "azure_openai_api_key": "save-limit-key-1234",
        "chat_deployment": "chat-dep",
        "embedding_deployment": "embed-dep",
    }
    for _ in range(2):
        r = client.put("/settings/ai", json=payload, headers=headers)
        assert r.status_code == 200

    throttled_save = client.put("/settings/ai", json=payload, headers=headers)
    assert throttled_save.status_code == 429
    assert int(throttled_save.headers["Retry-After"]) >= 1

    # Mode switching and credential deletion must stay unblocked for account recovery.
    assert client.patch("/settings/ai/mode", json={"mode": "default"}, headers=headers).status_code == 200
    assert client.delete("/settings/ai", headers=headers).status_code == 200

    rec = Recording(
        user_id=user["id"],
        title="Retry Limit Recording",
        file_path="uploads/nonexistent.wav",
        duration=5.0,
        source="uploaded",
    )
    db_session.add(rec)
    db_session.flush()
    tx = Transcription(recording_id=rec.id, status="completed")
    db_session.add(tx)
    db_session.commit()

    for _ in range(2):
        resp = client.post(f"/recordings/{rec.id}/transcription/retry", headers=headers)
        assert resp.status_code == 409

    throttled_retry = client.post(f"/recordings/{rec.id}/transcription/retry", headers=headers)
    assert throttled_retry.status_code == 429
    assert int(throttled_retry.headers["Retry-After"]) >= 1


def test_rate_limit_cleanup_failure_does_not_turn_allowed_request_into_503(client, db_session, monkeypatch):
    """Best-effort cleanup exceptions must be logged and swallowed after quota commit succeeds."""
    monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", True)
    monkeypatch.setattr(settings, "RATE_LIMIT_AUTH_LOGIN_MAX", 5)

    def _broken_cleanup(_session):
        raise OperationalError("cleanup timeout", {}, Exception("lock wait timeout"))

    monkeypatch.setattr(rate_limit, "_maybe_cleanup_expired_buckets", _broken_cleanup)

    resp = client.post(
        "/auth/login",
        data={"username": "nobody@example.com", "password": "bad"},
    )
    assert resp.status_code == 401
    bucket = db_session.query(RateLimitBucket).one()
    assert bucket.request_count == 1
