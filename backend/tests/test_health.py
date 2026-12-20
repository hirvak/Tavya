"""Smoke and readiness tests for the Tavya API health endpoints."""

from sqlalchemy.exc import OperationalError

from app.db import get_db
from app.main import app


def test_health_check_returns_healthy_status(client):
    response = client.get("/health")

    assert response.status_code == 200, (
        f"Expected HTTP 200 from /health, got {response.status_code}"
    )
    assert response.headers["content-type"].startswith("application/json")
    assert response.json() == {"status": "healthy"}


def test_liveness_and_readiness_endpoints_succeed(client):
    live = client.get("/health/live")
    assert live.status_code == 200
    assert live.json() == {"status": "alive"}

    ready = client.get("/health/ready")
    assert ready.status_code == 200
    assert ready.json() == {"status": "healthy"}


def test_readiness_returns_503_without_leaking_db_details_while_live_stays_200(client):
    class _BrokenSession:
        def execute(self, *_args, **_kwargs):
            raise OperationalError(
                "SELECT 1",
                {},
                Exception("FATAL password authentication failed for postgresql://voicenote:secret@db:5433/voicenote"),
            )

    prev_override = app.dependency_overrides.get(get_db)

    def _broken_db():
        yield _BrokenSession()

    app.dependency_overrides[get_db] = _broken_db
    try:
        live = client.get("/health/live")
        assert live.status_code == 200
        assert live.json() == {"status": "alive"}

        for path in ("/health", "/health/ready"):
            resp = client.get(path)
            assert resp.status_code == 503
            body_text = resp.text.lower()
            assert "secret" not in body_text
            assert "postgresql://" not in body_text
            assert "password" not in body_text
            assert resp.json() == {"detail": "Database unavailable."}
    finally:
        if prev_override is not None:
            app.dependency_overrides[get_db] = prev_override
        else:
            app.dependency_overrides.pop(get_db, None)


def test_health_check_rejects_post_method(client):
    response = client.post("/health")

    assert response.status_code == 405, (
        f"Expected HTTP 405 for POST /health, got {response.status_code}"
    )
