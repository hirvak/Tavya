"""Smoke tests for the VoiceNote API health endpoint."""


def test_health_check_returns_healthy_status(client):
    response = client.get("/health")

    assert response.status_code == 200, (
        f"Expected HTTP 200 from /health, got {response.status_code}"
    )
    assert response.headers["content-type"].startswith("application/json")
    assert response.json() == {"status": "healthy"}


def test_health_check_rejects_post_method(client):
    response = client.post("/health")

    assert response.status_code == 405, (
        f"Expected HTTP 405 for POST /health, got {response.status_code}"
    )
