
from app.schemas.ai_workspace import AIWorkspaceResponse
from app.services.ai_errors import (
    AIProviderResponseError,
    AIProviderUnavailableError,
    AIProviderTimeoutError,
)

ENDPOINT = "/ai-workspace/generate"


def test_ai_workspace_generate_success(client, authenticated_user, monkeypatch):
    _, headers = authenticated_user

    expected_response = AIWorkspaceResponse(
        tool="rewrite",
        result={"rewritten_text": "The revised text."},
        language="en",
    )

    def fake_run_workspace(request):
        assert request.tool == "rewrite"
        assert request.text == "Original text."
        return expected_response

    monkeypatch.setattr(
        "app.routers.ai_workspace.run_ai_workspace",
        fake_run_workspace,
    )

    response = client.post(
        ENDPOINT,
        json={
            "tool": "rewrite",
            "text": "Original text.",
            "language": "en",
        },
        headers=headers,
    )

    assert response.status_code == 200
    assert response.json()["tool"] == "rewrite"
    assert response.json()["result"]["rewritten_text"] == "The revised text."
    assert response.json()["language"] == "en"


def test_ai_workspace_requires_authentication(client):
    response = client.post(
        ENDPOINT,
        json={"tool": "rewrite", "text": "Original text."},
    )

    assert response.status_code == 401
    assert response.headers.get("www-authenticate") == "Bearer"


def test_ai_workspace_rejects_invalid_input(client, authenticated_user):
    _, headers = authenticated_user

    invalid_payloads = [
        {},
        {"tool": "unsupported_tool", "text": "Some text"},
        {"tool": "rewrite", "text": "   "},
        {"tool": "translation", "text": "Hello"},
        {
            "tool": "translation",
            "text": "Hello",
            "source_language": "en",
            "target_language": "en",
        },
    ]

    for payload in invalid_payloads:
        response = client.post(
            ENDPOINT,
            json=payload,
            headers=headers,
        )
        assert response.status_code == 422


def test_ai_workspace_handles_invalid_ai_response(
    client, authenticated_user, monkeypatch
):
    _, headers = authenticated_user

    def raise_invalid_response(request):
        raise AIProviderResponseError("Invalid AI output.")

    monkeypatch.setattr(
        "app.routers.ai_workspace.run_ai_workspace",
        raise_invalid_response,
    )

    response = client.post(
        ENDPOINT,
        json={"tool": "rewrite", "text": "Some text"},
        headers=headers,
    )

    assert response.status_code == 502
    assert response.json() == {
        "detail": "The AI service returned an invalid response."
    }


def test_ai_workspace_handles_provider_unavailable(
    client, authenticated_user, monkeypatch
):
    _, headers = authenticated_user

    def raise_unavailable(request):
        raise AIProviderUnavailableError("Provider unavailable.")

    monkeypatch.setattr(
        "app.routers.ai_workspace.run_ai_workspace",
        raise_unavailable,
    )

    response = client.post(
        ENDPOINT,
        json={"tool": "rewrite", "text": "Some text"},
        headers=headers,
    )

    assert response.status_code == 503
    assert response.json() == {
        "detail": "The AI service is temporarily unavailable."
    }


def test_ai_workspace_handles_provider_timeout(
    client, authenticated_user, monkeypatch
):
    _, headers = authenticated_user

    def raise_timeout(request):
        raise AIProviderTimeoutError("Provider timed out.")

    monkeypatch.setattr(
        "app.routers.ai_workspace.run_ai_workspace",
        raise_timeout,
    )

    response = client.post(
        ENDPOINT,
        json={"tool": "rewrite", "text": "Some text"},
        headers=headers,
    )

    assert response.status_code == 504
    assert response.json() == {
        "detail": "The AI service request timed out."
    }


def test_ai_workspace_handles_missing_provider_configuration(
    client, authenticated_user, monkeypatch
):
    _, headers = authenticated_user

    def raise_configuration_error(request):
        raise RuntimeError("Azure OpenAI is not configured.")

    monkeypatch.setattr(
        "app.routers.ai_workspace.run_ai_workspace",
        raise_configuration_error,
    )

    response = client.post(
        ENDPOINT,
        json={"tool": "rewrite", "text": "Some text"},
        headers=headers,
    )

    assert response.status_code == 503
    assert response.json() == {
        "detail": "AI service is currently unavailable."
    }
