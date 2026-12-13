
import pytest

from app.services.ai_errors import (
    AIProviderResponseError,
    AIProviderTimeoutError,
    AIProviderUnavailableError,
)


ENDPOINT = "/action-items/extract"

SAMPLE_ITEMS = [
    {
        "task": "Prepare database documentation",
        "assignee": "Hirva",
        "deadline": "Friday",
        "priority": "high",
        "source_quote": (
            "Hirva will prepare database documentation by Friday."
        ),
    }
]


def test_extract_action_items_success(
    client, authenticated_user, monkeypatch
):
    _, headers = authenticated_user

    from app.routers import action_items

    monkeypatch.setattr(
        action_items,
        "extract_action_items",
        lambda text: SAMPLE_ITEMS,
    )

    response = client.post(
        ENDPOINT,
        json={
            "text": "Hirva will prepare database documentation by Friday."
        },
        headers=headers,
    )

    assert response.status_code == 200
    assert response.json()["total"] == 1
    assert response.json()["action_items"][0]["task"] == (
        "Prepare database documentation"
    )


def test_extract_action_items_requires_authentication(client):
    response = client.post(
        ENDPOINT,
        json={"text": "Complete the project report."},
    )

    assert response.status_code == 401
    assert response.headers.get("www-authenticate") == "Bearer"


def test_extract_action_items_invalid_input(client, authenticated_user):
    _, headers = authenticated_user

    response = client.post(
        ENDPOINT,
        json={"text": ""},
        headers=headers,
    )

    assert response.status_code == 422


@pytest.mark.parametrize(
    ("error", "expected_status"),
    [
        (AIProviderTimeoutError("Provider timed out."), 504),
        (AIProviderUnavailableError("Provider unavailable."), 503),
        (AIProviderResponseError("Invalid AI response."), 502),
    ],
)
def test_extract_action_items_provider_errors(
    client,
    authenticated_user,
    monkeypatch,
    error,
    expected_status,
):
    _, headers = authenticated_user

    from app.routers import action_items

    def raise_error(text):
        raise error

    monkeypatch.setattr(
        action_items,
        "extract_action_items",
        raise_error,
    )

    response = client.post(
        ENDPOINT,
        json={"text": "Complete the project report."},
        headers=headers,
    )

    assert response.status_code == expected_status


def test_extract_action_items_from_note_success(
    client, authenticated_user, monkeypatch
):
    _, headers = authenticated_user

    note_response = client.post(
        "/notes/",
        json={
            "title": "Project Meeting",
            "content": "Hirva will prepare the database documentation by Friday.",
        },
        headers=headers,
    )
    assert note_response.status_code == 201
    note_id = note_response.json()["id"]

    from app.routers import action_items

    monkeypatch.setattr(
        action_items,
        "extract_action_items_from_note",
        lambda **kwargs: [
            {
                **SAMPLE_ITEMS[0],
                "source_type": "note",
                "note_id": note_id,
                "recording_id": None,
                "recording_title": None,
                "start_sec": None,
                "end_sec": None,
            }
        ],
    )

    response = client.post(
        f"/action-items/extract/note/{note_id}",
        headers=headers,
    )

    assert response.status_code == 200
    assert response.json()["total"] == 1
    assert response.json()["action_items"][0]["source_type"] == "note"
    assert response.json()["action_items"][0]["note_id"] == note_id


def test_extract_action_items_from_missing_note(
    client, authenticated_user
):
    _, headers = authenticated_user

    response = client.post(
        "/action-items/extract/note/999999",
        headers=headers,
    )

    assert response.status_code == 404


def test_extract_action_items_from_another_users_note(
    client, authenticated_user, second_authenticated_user
):
    _, headers_a = authenticated_user
    _, headers_b = second_authenticated_user

    note_response = client.post(
        "/notes/",
        json={
            "title": "Private Meeting",
            "content": "Complete the project report.",
        },
        headers=headers_a,
    )
    note_id = note_response.json()["id"]

    response = client.post(
        f"/action-items/extract/note/{note_id}",
        headers=headers_b,
    )

    assert response.status_code == 404


def test_extract_action_items_from_empty_note(
    client, authenticated_user
):
    _, headers = authenticated_user

    note_response = client.post(
        "/notes/",
        json={"title": "Empty Note", "content": ""},
        headers=headers,
    )
    assert note_response.status_code == 201

    note_id = note_response.json()["id"]

    response = client.post(
        f"/action-items/extract/note/{note_id}",
        headers=headers,
    )

    assert response.status_code == 422


from app.models.recording import Recording
from app.models.transcription import Transcription
from app.models.transcript_segment import TranscriptSegment


def _create_recording_with_transcription(
    db_session,
    user_id,
    status="completed",
):
    recording = Recording(
        user_id=user_id,
        title="Project Meeting",
        file_path="test-recording.wav",
        duration=60.0,
        source="uploaded",
    )
    db_session.add(recording)
    db_session.flush()

    transcription = Transcription(
        recording_id=recording.id,
        status=status,
        language="en",
        full_text="We need to finish the project report.",
    )
    db_session.add(transcription)
    db_session.flush()

    segment = TranscriptSegment(
        transcription_id=transcription.id,
        start_sec=12.5,
        end_sec=18.0,
        text="We need to finish the project report.",
    )
    db_session.add(segment)

    db_session.commit()
    db_session.refresh(recording)

    return recording


def test_extract_action_items_from_recording_success(
    client,
    db_session,
    authenticated_user,
    monkeypatch,
):
    user, headers = authenticated_user

    recording = _create_recording_with_transcription(
        db_session,
        user_id=user["id"],
    )

    from app.routers import action_items

    monkeypatch.setattr(
        action_items,
        "extract_action_items_from_recording",
        lambda **kwargs: [
            {
                **SAMPLE_ITEMS[0],
                "source_type": "recording",
                "note_id": None,
                "recording_id": recording.id,
                "recording_title": recording.title,
                "start_sec": 12.5,
                "end_sec": 18.0,
            }
        ],
    )

    response = client.post(
        f"/action-items/extract/recording/{recording.id}",
        headers=headers,
    )

    assert response.status_code == 200

    body = response.json()
    assert body["total"] == 1

    item = body["action_items"][0]
    assert item["source_type"] == "recording"
    assert item["recording_id"] == recording.id
    assert item["recording_title"] == "Project Meeting"
    assert item["start_sec"] == 12.5
    assert item["end_sec"] == 18.0


def test_extract_action_items_from_missing_recording(
    client,
    authenticated_user,
):
    _, headers = authenticated_user

    response = client.post(
        "/action-items/extract/recording/999999",
        headers=headers,
    )

    assert response.status_code == 404


def test_extract_action_items_from_recording_without_completed_transcription(
    client,
    db_session,
    authenticated_user,
):
    user, headers = authenticated_user

    recording = _create_recording_with_transcription(
        db_session,
        user_id=user["id"],
        status="pending",
    )

    response = client.post(
        f"/action-items/extract/recording/{recording.id}",
        headers=headers,
    )

    assert response.status_code == 422


def test_extract_action_items_from_another_users_recording(
    client,
    db_session,
    authenticated_user,
    second_authenticated_user,
):
    user_a, _ = authenticated_user
    _, headers_b = second_authenticated_user

    recording = _create_recording_with_transcription(
        db_session,
        user_id=user_a["id"],
    )

    response = client.post(
        f"/action-items/extract/recording/{recording.id}",
        headers=headers_b,
    )

    assert response.status_code == 404


def _create_saved_note_action_item(client, headers):
    note_response = client.post(
        "/notes/",
        json={
            "title": "Action Item Test Note",
            "content": "Complete the project documentation.",
        },
        headers=headers,
    )
    assert note_response.status_code == 201

    note_id = note_response.json()["id"]

    response = client.post(
        "/action-items/save",
        json={
            "task": "Complete the project documentation",
            "assignee": "Hirva",
            "deadline": "Friday",
            "priority": "high",
            "source_quote": "Complete the project documentation.",
            "note_id": note_id,
        },
        headers=headers,
    )
    assert response.status_code == 201

    return response.json()


def test_save_action_item_success(client, authenticated_user):
    _, headers = authenticated_user

    saved_item = _create_saved_note_action_item(client, headers)

    assert saved_item["id"] is not None
    assert saved_item["task"] == "Complete the project documentation"
    assert saved_item["status"] == "pending"
    assert saved_item["priority"] == "high"
    assert saved_item["note_id"] is not None
    assert saved_item["recording_id"] is None


def test_save_action_item_requires_exactly_one_source(
    client, authenticated_user
):
    _, headers = authenticated_user

    response = client.post(
        "/action-items/save",
        json={
            "task": "Complete project report",
        },
        headers=headers,
    )

    assert response.status_code == 422


def test_save_action_item_rejects_another_users_note(
    client,
    authenticated_user,
    second_authenticated_user,
):
    _, headers_a = authenticated_user
    _, headers_b = second_authenticated_user

    note_response = client.post(
        "/notes/",
        json={
            "title": "Private Note",
            "content": "Private project details.",
        },
        headers=headers_a,
    )
    note_id = note_response.json()["id"]

    response = client.post(
        "/action-items/save",
        json={
            "task": "Access another user's note",
            "note_id": note_id,
        },
        headers=headers_b,
    )

    assert response.status_code == 404


def test_get_action_items_returns_only_current_users_items(
    client,
    authenticated_user,
    second_authenticated_user,
):
    _, headers_a = authenticated_user
    _, headers_b = second_authenticated_user

    item_a = _create_saved_note_action_item(client, headers_a)
    _create_saved_note_action_item(client, headers_b)

    response = client.get(
        "/action-items",
        headers=headers_a,
    )

    assert response.status_code == 200

    items = response.json()

    assert len(items) == 1
    assert items[0]["id"] == item_a["id"]


def test_update_action_item_status_success(
    client, authenticated_user
):
    _, headers = authenticated_user

    saved_item = _create_saved_note_action_item(client, headers)

    response = client.patch(
        f"/action-items/{saved_item['id']}",
        json={"status": "completed"},
        headers=headers,
    )

    assert response.status_code == 200
    assert response.json()["status"] == "completed"


def test_update_another_users_action_item_returns_404(
    client,
    authenticated_user,
    second_authenticated_user,
):
    _, headers_a = authenticated_user
    _, headers_b = second_authenticated_user

    saved_item = _create_saved_note_action_item(client, headers_a)

    response = client.patch(
        f"/action-items/{saved_item['id']}",
        json={"status": "completed"},
        headers=headers_b,
    )

    assert response.status_code == 404


def test_delete_action_item_success(
    client, authenticated_user
):
    _, headers = authenticated_user

    saved_item = _create_saved_note_action_item(client, headers)

    response = client.delete(
        f"/action-items/{saved_item['id']}",
        headers=headers,
    )

    assert response.status_code == 204

    get_response = client.get(
        "/action-items",
        headers=headers,
    )

    assert get_response.status_code == 200
    assert all(
        item["id"] != saved_item["id"]
        for item in get_response.json()
    )


def test_delete_another_users_action_item_returns_404(
    client,
    authenticated_user,
    second_authenticated_user,
):
    _, headers_a = authenticated_user
    _, headers_b = second_authenticated_user

    saved_item = _create_saved_note_action_item(client, headers_a)

    response = client.delete(
        f"/action-items/{saved_item['id']}",
        headers=headers_b,
    )

    assert response.status_code == 404
