"""Transcription API endpoints integration tests against voicenote_test (Phase 8.1.5 Batch 2)."""
from unittest.mock import patch

from app.services.ai_errors import (
    AIProviderResponseError,
    AIProviderUnavailableError,
    AIProviderTimeoutError,
)
from app.schemas.ai_notes import AINoteResponse
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

from app.models.note import Note
from app.models.recording import Recording
from app.models.transcript_segment import TranscriptSegment
from app.models.transcription import Transcription

from app.schemas.ai_summary import AISummaryResponse

def _seed_recording(
    db_session,
    *,
    user_id: int,
    temp_audio_storage: Path,
    title: str = "Sample Recording",
    write_audio_file: bool = True,
) -> tuple[Recording, Path]:
    """Create a Recording row and optional isolated WAV file under temp_audio_storage."""
    user_dir = temp_audio_storage / str(user_id)
    user_dir.mkdir(parents=True, exist_ok=True)
    audio_path = user_dir / f"{uuid4().hex}.wav"
    if write_audio_file:
        audio_path.write_bytes(b"RIFF\x24\x00\x00\x00WAVEfmt test-recording")

    recording = Recording(
        user_id=user_id,
        title=title,
        file_path=str(audio_path),
        duration=12.0,
        source="uploaded",
    )
    db_session.add(recording)
    db_session.commit()
    db_session.refresh(recording)
    return recording, audio_path


def _seed_transcription(
    db_session,
    *,
    recording_id: int,
    status: str = "completed",
    requested_language: str | None = "en-IN",
    language: str | None = "en-IN",
    full_text: str | None = "Sample transcript text.",
    error_message: str | None = None,
    retry_count: int = 0,
    processing_started_at: datetime | None = None,
    completed_at: datetime | None = None,
    segments: list[tuple[float, float, str]] | None = None,
) -> tuple[Transcription, list[TranscriptSegment]]:
    """Create a Transcription row and ordered/unordered TranscriptSegment rows."""
    transcription = Transcription(
        recording_id=recording_id,
        requested_language=requested_language,
        language=language,
        status=status,
        full_text=full_text,
        error_message=error_message,
        retry_count=retry_count,
        processing_started_at=processing_started_at,
        completed_at=(
            completed_at
            if completed_at is not None or status != "completed"
            else datetime(2026, 3, 5, 10, 0, 0, tzinfo=timezone.utc)
        ),
    )
    db_session.add(transcription)
    db_session.flush()

    created_segments = []
    for start_sec, end_sec, text in segments or []:
        seg = TranscriptSegment(
            transcription_id=transcription.id,
            start_sec=start_sec,
            end_sec=end_sec,
            text=text,
        )
        db_session.add(seg)
        created_segments.append(seg)

    db_session.commit()
    db_session.refresh(transcription)
    for seg in created_segments:
        db_session.refresh(seg)
    return transcription, created_segments


def test_create_transcription_explicit_and_auto_language(
    client,
    db_session,
    authenticated_user,
    temp_audio_storage,
):
    user, headers = authenticated_user
    rec_explicit, _ = _seed_recording(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Explicit Lang Call",
    )
    rec_auto, _ = _seed_recording(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Auto Lang Call",
    )

    resp_explicit = client.post(
        f"/recordings/{rec_explicit.id}/transcribe",
        json={"language": "gu-IN"},
        headers=headers,
    )
    assert resp_explicit.status_code == 202
    body1 = resp_explicit.json()
    assert body1["recording_id"] == rec_explicit.id
    assert body1["requested_language"] == "gu-IN"
    assert body1["language"] is None
    assert body1["status"] == "pending"
    assert body1["retry_count"] == 0
    assert body1["segments"] == []

    resp_auto = client.post(
        f"/recordings/{rec_auto.id}/transcribe",
        json={"language": None},
        headers=headers,
    )
    assert resp_auto.status_code == 202
    body2 = resp_auto.json()
    assert body2["recording_id"] == rec_auto.id
    assert body2["requested_language"] is None
    assert body2["status"] == "pending"


def test_create_transcription_missing_recording_missing_audio_and_duplicate(
    client,
    db_session,
    authenticated_user,
    temp_audio_storage,
):
    user, headers = authenticated_user
    missing_audio_rec, _ = _seed_recording(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Missing Disk Audio",
        write_audio_file=False,
    )
    valid_rec, _ = _seed_recording(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Valid Recording",
    )

    no_rec = client.post(
        "/recordings/999999/transcribe",
        json={"language": "en-IN"},
        headers=headers,
    )
    assert no_rec.status_code == 404
    assert no_rec.json() == {"detail": "Recording not found."}

    no_file = client.post(
        f"/recordings/{missing_audio_rec.id}/transcribe",
        json={"language": "en-IN"},
        headers=headers,
    )
    assert no_file.status_code == 404
    assert no_file.json() == {"detail": "Audio file not found."}

    first = client.post(
        f"/recordings/{valid_rec.id}/transcribe",
        json={"language": "en-IN"},
        headers=headers,
    )
    assert first.status_code == 202

    duplicate = client.post(
        f"/recordings/{valid_rec.id}/transcribe",
        json={"language": "en-IN"},
        headers=headers,
    )
    assert duplicate.status_code == 409
    assert duplicate.json() == {
        "detail": (
            "A transcription already exists for this recording. "
            "Use the retry endpoint if it failed."
        )
    }


def test_get_transcription_orders_segments_and_handles_missing(
    client,
    db_session,
    authenticated_user,
    temp_audio_storage,
):
    user, headers = authenticated_user
    rec_with_tx, _ = _seed_recording(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Ordered Segments Call",
    )
    rec_without_tx, _ = _seed_recording(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="No Transcription Call",
    )

    transcription, _ = _seed_transcription(
        db_session,
        recording_id=rec_with_tx.id,
        status="completed",
        full_text="First line Second line",
        segments=[
            (5.5, 8.0, "Second line"),
            (1.0, 2.5, "First line"),
        ],
    )

    ok_resp = client.get(f"/recordings/{rec_with_tx.id}/transcription", headers=headers)
    assert ok_resp.status_code == 200
    body = ok_resp.json()
    assert body["id"] == transcription.id
    assert body["status"] == "completed"
    assert [(s["start_sec"], s["end_sec"], s["text"]) for s in body["segments"]] == [
        (1.0, 2.5, "First line"),
        (5.5, 8.0, "Second line"),
    ]

    assert client.get("/recordings/999999/transcription", headers=headers).status_code == 404
    missing_tx = client.get(f"/recordings/{rec_without_tx.id}/transcription", headers=headers)
    assert missing_tx.status_code == 404
    assert missing_tx.json() == {"detail": "Transcription not found."}


def test_retry_transcription_rejects_non_failed_and_missing_audio(
    client,
    db_session,
    authenticated_user,
    temp_audio_storage,
):
    user, headers = authenticated_user

    for disallowed_status in ("pending", "processing", "completed"):
        rec, _ = _seed_recording(
            db_session,
            user_id=user["id"],
            temp_audio_storage=temp_audio_storage,
            title=f"Rec {disallowed_status}",
        )
        _seed_transcription(db_session, recording_id=rec.id, status=disallowed_status)

        resp = client.post(f"/recordings/{rec.id}/transcription/retry", headers=headers)
        assert resp.status_code == 409
        assert resp.json() == {
            "detail": (
                "Only failed transcriptions can be retried. "
                f"Current status: {disallowed_status}"
            )
        }

    # Missing source file on failed transcription must return 404 without incrementing retry_count
    missing_file_rec, _ = _seed_recording(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Missing File Retry",
        write_audio_file=False,
    )
    failed_tx, _ = _seed_transcription(
        db_session,
        recording_id=missing_file_rec.id,
        status="failed",
        error_message="Original failure",
        retry_count=0,
    )

    missing_resp = client.post(
        f"/recordings/{missing_file_rec.id}/transcription/retry",
        headers=headers,
    )
    assert missing_resp.status_code == 404
    assert missing_resp.json() == {"detail": "Original audio file not found."}

    db_session.expire_all()
    persisted = db_session.query(Transcription).filter(Transcription.id == failed_tx.id).one()
    assert persisted.retry_count == 0
    assert persisted.status == "failed"


def test_retry_transcription_allows_three_retries_resets_state_and_blocks_fourth(
    client,
    db_session,
    authenticated_user,
    temp_audio_storage,
):
    user, headers = authenticated_user
    rec, _ = _seed_recording(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Retryable Recording",
    )
    tx, _ = _seed_transcription(
        db_session,
        recording_id=rec.id,
        status="failed",
        full_text="Stale partial text",
        error_message="Transient Azure outage",
        retry_count=0,
        processing_started_at=datetime(2026, 3, 5, 9, 55, 0, tzinfo=timezone.utc),
        completed_at=datetime(2026, 3, 5, 9, 56, 0, tzinfo=timezone.utc),
        segments=[(0.5, 2.0, "Stale segment")],
    )

    for expected_attempt in (1, 2, 3):
        retry_resp = client.post(f"/recordings/{rec.id}/transcription/retry", headers=headers)
        assert retry_resp.status_code == 202
        body = retry_resp.json()
        assert body["status"] == "pending"
        assert body["retry_count"] == expected_attempt
        assert body["full_text"] is None
        assert body["error_message"] is None
        assert body["completed_at"] is None
        assert body["segments"] == []

        db_session.expire_all()
        db_tx = db_session.query(Transcription).filter(Transcription.id == tx.id).one()
        assert db_tx.processing_started_at is None
        assert db_tx.segments == []

        # Simulate worker failing again before the next retry
        db_tx.status = "failed"
        db_tx.error_message = f"Failure #{expected_attempt}"
        db_session.commit()

    fourth_resp = client.post(f"/recordings/{rec.id}/transcription/retry", headers=headers)
    assert fourth_resp.status_code == 409
    assert fourth_resp.json() == {"detail": "Maximum retry limit reached."}

    db_session.expire_all()
    assert db_session.query(Transcription).filter(Transcription.id == tx.id).one().retry_count == 3


def test_create_note_from_full_transcript_titles(
    client,
    db_session,
    authenticated_user,
    temp_audio_storage,
):
    user, headers = authenticated_user
    rec, _ = _seed_recording(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Weekly Architecture",
    )
    _seed_transcription(
        db_session,
        recording_id=rec.id,
        status="completed",
        full_text="Discussed indexing and retry limits.",
        segments=[(0.0, 4.0, "Discussed indexing and retry limits.")],
    )

    default_title_resp = client.post(
        f"/recordings/{rec.id}/notes",
        json={"mode": "full"},
        headers=headers,
    )
    assert default_title_resp.status_code == 201
    note1 = default_title_resp.json()
    assert note1["user_id"] == user["id"]
    assert note1["recording_id"] == rec.id
    assert note1["title"] == "Notes from Weekly Architecture"
    assert note1["content"] == "Discussed indexing and retry limits."

    custom_title_resp = client.post(
        f"/recordings/{rec.id}/notes",
        json={"mode": "full", "title": "  Custom Summary Title  "},
        headers=headers,
    )
    assert custom_title_resp.status_code == 201
    assert custom_title_resp.json()["title"] == "Custom Summary Title"


def test_create_note_from_selected_segments_chronological_order(
    client,
    db_session,
    authenticated_user,
    temp_audio_storage,
):
    user, headers = authenticated_user
    rec, _ = _seed_recording(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Design Review",
    )
    _, segs = _seed_transcription(
        db_session,
        recording_id=rec.id,
        status="completed",
        full_text="First point. Middle point. Third point.",
        segments=[
            (10.0, 12.0, "  Third point. "),
            (1.0, 3.0, " First point.  "),
            (5.0, 7.0, "Middle point."),
        ],
    )
    seg_third, seg_first, _ = segs

    resp = client.post(
        f"/recordings/{rec.id}/notes",
        json={
            "mode": "selected",
            "title": "Action Items",
            "segment_ids": [seg_third.id, seg_first.id],
        },
        headers=headers,
    )
    assert resp.status_code == 201
    body = resp.json()
    assert body["title"] == "Action Items"
    assert body["recording_id"] == rec.id
    assert body["content"] == "First point.\n\nThird point."


def test_create_note_from_transcript_validation_and_state_errors(
    client,
    db_session,
    authenticated_user,
    temp_audio_storage,
):
    user, headers = authenticated_user
    rec_a, _ = _seed_recording(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Primary Rec",
    )
    _, segs_a = _seed_transcription(
        db_session,
        recording_id=rec_a.id,
        status="completed",
        full_text="Segment A",
        segments=[(0.0, 2.0, "Segment A")],
    )

    rec_other, _ = _seed_recording(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Other Own Rec",
    )
    _, segs_other = _seed_transcription(
        db_session,
        recording_id=rec_other.id,
        status="completed",
        full_text="Foreign segment",
        segments=[(0.0, 2.0, "Foreign segment")],
    )

    rec_incomplete, _ = _seed_recording(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Pending Rec",
    )
    _seed_transcription(db_session, recording_id=rec_incomplete.id, status="pending", full_text=None)

    rec_empty, _ = _seed_recording(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Silent Rec",
    )
    _seed_transcription(db_session, recording_id=rec_empty.id, status="completed", full_text="   ")

    # Pydantic schema rejections -> 422
    invalid_payloads = [
        {"mode": "selected"},
        {"mode": "selected", "segment_ids": []},
        {"mode": "selected", "segment_ids": [segs_a[0].id, segs_a[0].id]},
        {"mode": "full", "segment_ids": [segs_a[0].id]},
        {"mode": "full", "title": "   "},
    ]
    for payload in invalid_payloads:
        resp = client.post(f"/recordings/{rec_a.id}/notes", json=payload, headers=headers)
        assert resp.status_code == 422

    # Segment from user's other recording -> 400
    foreign_seg = client.post(
        f"/recordings/{rec_a.id}/notes",
        json={"mode": "selected", "segment_ids": [segs_other[0].id]},
        headers=headers,
    )
    assert foreign_seg.status_code == 400
    assert foreign_seg.json() == {
        "detail": (
            "One or more selected segments do not belong "
            "to this recording's transcription."
        )
    }

    # Incomplete transcription -> 409
    incomplete_resp = client.post(
        f"/recordings/{rec_incomplete.id}/notes",
        json={"mode": "full"},
        headers=headers,
    )
    assert incomplete_resp.status_code == 409
    assert incomplete_resp.json() == {"detail": "Only completed transcriptions can be saved as notes."}

    # Empty transcript content -> 409
    empty_resp = client.post(
        f"/recordings/{rec_empty.id}/notes",
        json={"mode": "full"},
        headers=headers,
    )
    assert empty_resp.status_code == 409
    assert empty_resp.json() == {"detail": "The selected transcript contains no text."}


def test_update_transcript_segment_rebuilds_full_text_and_validates(
    client,
    db_session,
    authenticated_user,
    temp_audio_storage,
):
    user, headers = authenticated_user
    rec, _ = _seed_recording(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Editable Transcript",
    )
    tx, segs = _seed_transcription(
        db_session,
        recording_id=rec.id,
        status="completed",
        full_text="First sentence. Second sentence.",
        segments=[
            (4.5, 7.25, "Second sentence."),
            (0.5, 3.0, "First sentence."),
        ],
    )
    seg_second, seg_first = segs

    other_rec, _ = _seed_recording(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Other Editable Rec",
    )
    _, other_segs = _seed_transcription(
        db_session,
        recording_id=other_rec.id,
        status="completed",
        segments=[(0.0, 1.0, "Other rec segment")],
    )

    pending_rec, _ = _seed_recording(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Pending Editable",
    )
    _, pending_segs = _seed_transcription(
        db_session,
        recording_id=pending_rec.id,
        status="pending",
        full_text=None,
        segments=[(0.0, 1.0, "Locked segment")],
    )

    patch_resp = client.patch(
        f"/recordings/{rec.id}/transcription/segments/{seg_first.id}",
        json={"text": "  Updated first sentence.  "},
        headers=headers,
    )
    assert patch_resp.status_code == 200
    body = patch_resp.json()
    assert body == {
        "id": seg_first.id,
        "start_sec": 0.5,
        "end_sec": 3.0,
        "text": "Updated first sentence.",
    }

    db_session.expire_all()
    refreshed_tx = db_session.query(Transcription).filter(Transcription.id == tx.id).one()
    assert refreshed_tx.full_text == "Updated first sentence. Second sentence."
    assert refreshed_tx.segments[0].id == seg_first.id
    assert refreshed_tx.segments[1].id == seg_second.id

    # Blank/whitespace text -> 422
    assert (
        client.patch(
            f"/recordings/{rec.id}/transcription/segments/{seg_first.id}",
            json={"text": "   "},
            headers=headers,
        ).status_code
        == 422
    )

    # Incomplete transcription -> 409
    inc_resp = client.patch(
        f"/recordings/{pending_rec.id}/transcription/segments/{pending_segs[0].id}",
        json={"text": "Attempt"},
        headers=headers,
    )
    assert inc_resp.status_code == 409
    assert inc_resp.json() == {"detail": "Only completed transcriptions can be edited."}

    # Missing or foreign segment ID -> 404
    for bad_seg_id in (999999, other_segs[0].id):
        not_found = client.patch(
            f"/recordings/{rec.id}/transcription/segments/{bad_seg_id}",
            json={"text": "Nope"},
            headers=headers,
        )
        assert not_found.status_code == 404
        assert not_found.json() == {"detail": "Transcript segment not found."}


def test_export_transcription_txt_sanitization_and_errors(
    client,
    db_session,
    authenticated_user,
    temp_audio_storage,
):
    user, headers = authenticated_user
    rec_clean, _ = _seed_recording(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Sprint #1 / Review: Q2!",
    )
    _seed_transcription(
        db_session,
        recording_id=rec_clean.id,
        status="completed",
        full_text="Final exported transcript content.",
    )

    rec_fallback, _ = _seed_recording(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="!!!...",
    )
    _seed_transcription(
        db_session,
        recording_id=rec_fallback.id,
        status="completed",
        full_text="Fallback filename content.",
    )

    rec_pending, _ = _seed_recording(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Pending Export",
    )
    _seed_transcription(db_session, recording_id=rec_pending.id, status="pending", full_text=None)

    rec_blank, _ = _seed_recording(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Blank Export",
    )
    _seed_transcription(db_session, recording_id=rec_blank.id, status="completed", full_text="   ")

    ok_resp = client.get(f"/recordings/{rec_clean.id}/transcription/export", headers=headers)
    assert ok_resp.status_code == 200
    assert ok_resp.headers["content-type"].startswith("text/plain")
    assert ok_resp.headers.get("content-disposition") == (
        'attachment; filename="Sprint_1_Review_Q2_transcript.txt"'
    )
    assert ok_resp.text == "Final exported transcript content."

    fallback_resp = client.get(f"/recordings/{rec_fallback.id}/transcription/export", headers=headers)
    assert fallback_resp.status_code == 200
    assert fallback_resp.headers.get("content-disposition") == (
        f'attachment; filename="recording_{rec_fallback.id}_transcript.txt"'
    )
    assert fallback_resp.text == "Fallback filename content."

    pending_resp = client.get(f"/recordings/{rec_pending.id}/transcription/export", headers=headers)
    assert pending_resp.status_code == 409
    assert pending_resp.json() == {"detail": "Only completed transcriptions can be exported."}

    blank_resp = client.get(f"/recordings/{rec_blank.id}/transcription/export", headers=headers)
    assert blank_resp.status_code == 409
    assert blank_resp.json() == {"detail": "Transcript contains no text to export."}


def test_transcriptions_require_authentication_401(client):
    requests = [
        ("POST", "/recordings/1/transcribe", {"json": {"language": "en-IN"}}),
        ("GET", "/recordings/1/transcription", {}),
        ("POST", "/recordings/1/transcription/retry", {}),
        ("POST", "/recordings/1/notes", {"json": {"mode": "full"}}),
        ("PATCH", "/recordings/1/transcription/segments/1", {"json": {"text": "Updated"}}),
        ("GET", "/recordings/1/transcription/export", {}),
    ]

    for method, path, kwargs in requests:
        resp = client.request(method, path, **kwargs)
        assert resp.status_code == 401
        assert resp.headers.get("www-authenticate") == "Bearer"


def test_transcriptions_cross_user_isolation_returns_404(
    client,
    db_session,
    authenticated_user,
    second_authenticated_user,
    temp_audio_storage,
):
    user_a, _ = authenticated_user
    _, headers_b = second_authenticated_user

    rec_a, _ = _seed_recording(
        db_session,
        user_id=user_a["id"],
        temp_audio_storage=temp_audio_storage,
        title="User A Private Recording",
    )
    tx_a, segs_a = _seed_transcription(
        db_session,
        recording_id=rec_a.id,
        status="completed",
        full_text="User A private transcript.",
        segments=[(0.0, 2.0, "User A private transcript.")],
    )
    seg_a_id = segs_a[0].id

    cross_requests = [
        ("POST", f"/recordings/{rec_a.id}/transcribe", {"json": {"language": "en-IN"}}),
        ("GET", f"/recordings/{rec_a.id}/transcription", {}),
        ("POST", f"/recordings/{rec_a.id}/transcription/retry", {}),
        ("POST", f"/recordings/{rec_a.id}/notes", {"json": {"mode": "full"}}),
        ("PATCH", f"/recordings/{rec_a.id}/transcription/segments/{seg_a_id}", {"json": {"text": "Hijacked"}}),
        ("GET", f"/recordings/{rec_a.id}/transcription/export", {}),
    ]

    for method, path, kwargs in cross_requests:
        resp = client.request(method, path, headers=headers_b, **kwargs)
        assert resp.status_code == 404
        assert resp.json() == {"detail": "Recording not found."}

    # Confirm Owner A's transcription, segment, and notes remain untouched
    db_session.expire_all()
    persisted_tx = db_session.query(Transcription).filter(Transcription.id == tx_a.id).one()
    assert persisted_tx.status == "completed"
    assert persisted_tx.full_text == "User A private transcript."
    assert persisted_tx.segments[0].text == "User A private transcript."
    assert db_session.query(Note).filter(Note.recording_id == rec_a.id).count() == 0


def test_generate_ai_summary_success(
    client,
    db_session,
    authenticated_user,
    temp_audio_storage,
    monkeypatch,
):
    user, headers = authenticated_user

    recording, _ = _seed_recording(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
    )

    transcript_text = (
        "The team discussed the project deadline. "
        "Rahul will complete the dashboard and Priya "
        "will finish authentication by Friday."
    )

    _seed_transcription(
        db_session,
        recording_id=recording.id,
        status="completed",
        full_text=transcript_text,
    )

    # Mock the AI service so no real Azure API call is made.
    def fake_generate_summary(transcript, language):
        assert transcript == transcript_text
        assert language == "en"

        return AISummaryResponse(
            summary="The team discussed the project deadline.",
            key_points=[
                "The dashboard must be completed.",
                "Authentication must be finished.",
            ],
            action_items=[
                "Rahul will complete the dashboard.",
                "Priya will finish authentication by Friday.",
            ],
            language="en",
        )

    monkeypatch.setattr(
        "app.routers.transcriptions.generate_summary",
        fake_generate_summary,
    )

    response = client.post(
        f"/recordings/{recording.id}/transcription/summary",
        json={"language": "en"},
        headers=headers,
    )

    assert response.status_code == 200

    body = response.json()

    assert body["summary"] == (
        "The team discussed the project deadline."
    )
    assert len(body["key_points"]) == 2
    assert len(body["action_items"]) == 2
    assert body["language"] == "en"


def test_generate_ai_summary_missing_recording_and_transcription(
    client,
    db_session,
    authenticated_user,
    temp_audio_storage,
):
    user, headers = authenticated_user

    # Case 1: Recording does not exist.
    missing_recording_response = client.post(
        "/recordings/999999/transcription/summary",
        json={"language": "en"},
        headers=headers,
    )

    assert missing_recording_response.status_code == 404
    assert missing_recording_response.json() == {
        "detail": "Recording not found."
    }

    # Case 2: Recording exists, but transcription does not.
    recording, _ = _seed_recording(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
    )

    missing_transcription_response = client.post(
        f"/recordings/{recording.id}/transcription/summary",
        json={"language": "en"},
        headers=headers,
    )

    assert missing_transcription_response.status_code == 404
    assert missing_transcription_response.json() == {
        "detail": "Transcription not found."
    }

def test_generate_ai_summary_cross_user_access_returns_404(
    client,
    db_session,
    authenticated_user,
    second_authenticated_user,
    temp_audio_storage,
    monkeypatch,
):
    user_a, _ = authenticated_user
    _, headers_b = second_authenticated_user

    recording, _ = _seed_recording(
        db_session,
        user_id=user_a["id"],
        temp_audio_storage=temp_audio_storage,
    )

    _seed_transcription(
        db_session,
        recording_id=recording.id,
        status="completed",
        full_text="Private transcript belonging to user A.",
    )

    # The AI service must not be called for an unauthorized user.
    def unexpected_summary_call(*args, **kwargs):
        raise AssertionError("AI service should not be called.")

    monkeypatch.setattr(
        "app.routers.transcriptions.generate_summary",
        unexpected_summary_call,
    )

    response = client.post(
        f"/recordings/{recording.id}/transcription/summary",
        json={"language": "en"},
        headers=headers_b,
    )

    assert response.status_code == 404
    assert response.json() == {
        "detail": "Recording not found."
    }


def test_generate_ai_summary_rejects_incomplete_and_empty_transcripts(
    client,
    db_session,
    authenticated_user,
    temp_audio_storage,
):
    user, headers = authenticated_user

    # Case 1: Transcription is still processing.
    pending_recording, _ = _seed_recording(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
    )

    _seed_transcription(
        db_session,
        recording_id=pending_recording.id,
        status="processing",
        full_text="Partial transcript.",
    )

    pending_response = client.post(
        f"/recordings/{pending_recording.id}/transcription/summary",
        json={"language": "en"},
        headers=headers,
    )

    assert pending_response.status_code == 409
    assert pending_response.json() == {
        "detail": "Only completed transcriptions can be summarized."
    }

    # Case 2: Transcription is completed but contains only whitespace.
    empty_recording, _ = _seed_recording(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
    )

    _seed_transcription(
        db_session,
        recording_id=empty_recording.id,
        status="completed",
        full_text="   ",
    )

    empty_response = client.post(
        f"/recordings/{empty_recording.id}/transcription/summary",
        json={"language": "en"},
        headers=headers,
    )

    assert empty_response.status_code == 409
    assert empty_response.json() == {
        "detail": "Transcript contains no text to summarize."
    }


def test_generate_ai_summary_requires_authentication(client):
    response = client.post(
        "/recordings/1/transcription/summary",
        json={"language": "en"},
    )

    assert response.status_code == 401
    assert response.headers.get("www-authenticate") == "Bearer"


def test_generate_ai_summary_rejects_unsupported_language(
    client,
    authenticated_user,
):
    _, headers = authenticated_user

    for language in ("fr", "es", "en-IN", ""):
        response = client.post(
            "/recordings/1/transcription/summary",
            json={"language": language},
            headers=headers,
        )

        assert response.status_code == 422

def test_generate_ai_summary_handles_timeout(
    client,
    db_session,
    authenticated_user,
    temp_audio_storage,
    monkeypatch,
):
    user, headers = authenticated_user

    recording, _ = _seed_recording(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
    )

    _seed_transcription(
        db_session,
        recording_id=recording.id,
        status="completed",
        full_text="The team discussed the project deadline.",
    )

    def raise_timeout(*args, **kwargs):
        raise AIProviderTimeoutError("AI service timed out.")

    monkeypatch.setattr(
        "app.routers.transcriptions.generate_summary",
        raise_timeout,
    )

    response = client.post(
        f"/recordings/{recording.id}/transcription/summary",
        json={"language": "en"},
        headers=headers,
    )

    assert response.status_code == 504
    assert response.json() == {
        "detail": "AI service request timed out."
    }

def test_generate_ai_summary_handles_connection_error(
    client,
    db_session,
    authenticated_user,
    temp_audio_storage,
    monkeypatch,
):
    user, headers = authenticated_user

    recording, _ = _seed_recording(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
    )

    _seed_transcription(
        db_session,
        recording_id=recording.id,
        status="completed",
        full_text="The team discussed the project deadline.",
    )

    def raise_connection_error(*args, **kwargs):
        raise AIProviderUnavailableError("Connection error.")

    monkeypatch.setattr(
        "app.routers.transcriptions.generate_summary",
        raise_connection_error,
    )

    response = client.post(
        f"/recordings/{recording.id}/transcription/summary",
        json={"language": "en"},
        headers=headers,
    )

    assert response.status_code == 503
    assert response.json() == {
        "detail": "AI service is temporarily unavailable."
    }

def test_generate_ai_summary_handles_rate_limit(
    client,
    db_session,
    authenticated_user,
    temp_audio_storage,
    monkeypatch,
):
    user, headers = authenticated_user

    recording, _ = _seed_recording(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
    )

    _seed_transcription(
        db_session,
        recording_id=recording.id,
        status="completed",
        full_text="The team discussed the project deadline.",
    )

    def raise_rate_limit(*args, **kwargs):
        raise AIProviderUnavailableError("Rate limit exceeded.")

    monkeypatch.setattr(
        "app.routers.transcriptions.generate_summary",
        raise_rate_limit,
    )

    response = client.post(
        f"/recordings/{recording.id}/transcription/summary",
        json={"language": "en"},
        headers=headers,
    )

    assert response.status_code == 503
    assert response.json() == {
        "detail": "AI service is temporarily unavailable."
    }

def test_generate_ai_summary_handles_invalid_response(
    client,
    db_session,
    authenticated_user,
    temp_audio_storage,
    monkeypatch,
):
    user, headers = authenticated_user

    recording, _ = _seed_recording(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
    )

    _seed_transcription(
        db_session,
        recording_id=recording.id,
        status="completed",
        full_text="The team discussed the project deadline.",
    )

    def raise_invalid_response(*args, **kwargs):
        raise AIProviderResponseError("Invalid AI response.")

    monkeypatch.setattr(
        "app.routers.transcriptions.generate_summary",
        raise_invalid_response,
    )

    response = client.post(
        f"/recordings/{recording.id}/transcription/summary",
        json={"language": "en"},
        headers=headers,
    )

    assert response.status_code == 502
    assert response.json() == {
        "detail": "Unable to generate the AI response."
    }



def test_generate_ai_notes_success(
    client,
    db_session,
    authenticated_user,
    temp_audio_storage,
):
    user, headers = authenticated_user

    recording, _ = _seed_recording(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
    )

    _seed_transcription(
        db_session,
        recording_id=recording.id,
        full_text="We discussed the project timeline and deadlines.",
    )

    mock_result = AINoteResponse(
        title="Project Meeting Notes",
        content="## Discussion\n- Project timeline\n- Deadlines",
        note_type="meeting",
        language="en",
    )

    with patch(
        "app.routers.transcriptions.generate_ai_notes",
        return_value=mock_result,
    ) as mock_generate:

        response = client.post(
            f"/recordings/{recording.id}/transcription/ai-notes",
            json={
                "note_type": "meeting",
                "language": "en",
            },
            headers=headers,
        )

    assert response.status_code == 200

    body = response.json()

    assert body["title"] == "Project Meeting Notes"
    assert body["note_type"] == "meeting"
    assert body["language"] == "en"
    assert "Project timeline" in body["content"]

    mock_generate.assert_called_once()


def test_generate_ai_notes_missing_recording_and_transcription(
    client,
    db_session,
    authenticated_user,
    temp_audio_storage,
):
    user, headers = authenticated_user

    # Case 1: Recording does not exist.
    missing_recording_response = client.post(
        "/recordings/999999/transcription/ai-notes",
        json={
            "note_type": "meeting",
            "language": "en",
        },
        headers=headers,
    )

    assert missing_recording_response.status_code == 404
    assert missing_recording_response.json() == {
        "detail": "Recording not found."
    }

    # Case 2: Recording exists, but transcription does not.
    recording, _ = _seed_recording(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
    )

    missing_transcription_response = client.post(
        f"/recordings/{recording.id}/transcription/ai-notes",
        json={
            "note_type": "meeting",
            "language": "en",
        },
        headers=headers,
    )

    assert missing_transcription_response.status_code == 404
    assert missing_transcription_response.json() == {
        "detail": "Transcription not found."
    }


def test_generate_ai_notes_rejects_incomplete_and_empty_transcripts(
    client,
    db_session,
    authenticated_user,
    temp_audio_storage,
):
    user, headers = authenticated_user

    # Case 1: Transcription is still processing.
    pending_recording, _ = _seed_recording(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
    )

    _seed_transcription(
        db_session,
        recording_id=pending_recording.id,
        status="processing",
        full_text="Partial transcript.",
    )

    pending_response = client.post(
        f"/recordings/{pending_recording.id}/transcription/ai-notes",
        json={"note_type": "meeting", "language": "en"},
        headers=headers,
    )

    assert pending_response.status_code == 409
    assert pending_response.json() == {
        "detail": "Only completed transcriptions can generate AI notes."
    }

    # Case 2: Transcription is completed but contains only whitespace.
    empty_recording, _ = _seed_recording(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
    )

    _seed_transcription(
        db_session,
        recording_id=empty_recording.id,
        status="completed",
        full_text="   ",
    )

    empty_response = client.post(
        f"/recordings/{empty_recording.id}/transcription/ai-notes",
        json={"note_type": "meeting", "language": "en"},
        headers=headers,
    )

    assert empty_response.status_code == 409
    assert empty_response.json() == {
        "detail": "Transcription contains no text."
    }


def test_generate_ai_notes_cross_user_access_returns_404(
    client,
    db_session,
    authenticated_user,
    second_authenticated_user,
    temp_audio_storage,
    monkeypatch,
):
    user_a, _ = authenticated_user
    _, headers_b = second_authenticated_user

    recording, _ = _seed_recording(
        db_session,
        user_id=user_a["id"],
        temp_audio_storage=temp_audio_storage,
    )

    _seed_transcription(
        db_session,
        recording_id=recording.id,
        status="completed",
        full_text="Private transcript belonging to user A.",
    )

    def unexpected_ai_notes_call(*args, **kwargs):
        raise AssertionError("AI notes service should not be called.")

    monkeypatch.setattr(
        "app.routers.transcriptions.generate_ai_notes",
        unexpected_ai_notes_call,
    )

    response = client.post(
        f"/recordings/{recording.id}/transcription/ai-notes",
        json={"note_type": "meeting", "language": "en"},
        headers=headers_b,
    )

    assert response.status_code == 404
    assert response.json() == {
        "detail": "Recording not found."
    }


def test_generate_ai_notes_requires_authentication(client):
    response = client.post(
        "/recordings/1/transcription/ai-notes",
        json={
            "note_type": "meeting",
            "language": "en",
        },
    )

    assert response.status_code == 401
    assert response.headers.get("www-authenticate") == "Bearer"


def test_generate_ai_notes_handles_timeout(
    client,
    db_session,
    authenticated_user,
    temp_audio_storage,
    monkeypatch,
):
    user, headers = authenticated_user

    recording, _ = _seed_recording(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
    )

    _seed_transcription(
        db_session,
        recording_id=recording.id,
        status="completed",
        full_text="The team discussed the project deadline.",
    )

    def raise_timeout(*args, **kwargs):
        raise AIProviderTimeoutError("AI service timed out.")

    monkeypatch.setattr(
        "app.routers.transcriptions.generate_ai_notes",
        raise_timeout,
    )

    response = client.post(
        f"/recordings/{recording.id}/transcription/ai-notes",
        json={"note_type": "meeting", "language": "en"},
        headers=headers,
    )

    assert response.status_code == 504
    assert response.json() == {
        "detail": "AI service request timed out."
    }


def test_generate_ai_notes_handles_connection_error(
    client,
    db_session,
    authenticated_user,
    temp_audio_storage,
    monkeypatch,
):
    user, headers = authenticated_user

    recording, _ = _seed_recording(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
    )

    _seed_transcription(
        db_session,
        recording_id=recording.id,
        status="completed",
        full_text="The team discussed the project deadline.",
    )

    def raise_connection_error(*args, **kwargs):
        raise AIProviderUnavailableError("Connection error.")

    monkeypatch.setattr(
        "app.routers.transcriptions.generate_ai_notes",
        raise_connection_error,
    )

    response = client.post(
        f"/recordings/{recording.id}/transcription/ai-notes",
        json={"note_type": "meeting", "language": "en"},
        headers=headers,
    )

    assert response.status_code == 503
    assert response.json() == {
        "detail": "AI service is temporarily unavailable."
    }


def test_generate_ai_notes_handles_rate_limit(
    client,
    db_session,
    authenticated_user,
    temp_audio_storage,
    monkeypatch,
):
    user, headers = authenticated_user

    recording, _ = _seed_recording(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
    )

    _seed_transcription(
        db_session,
        recording_id=recording.id,
        status="completed",
        full_text="The team discussed the project deadline.",
    )

    def raise_rate_limit(*args, **kwargs):
        raise AIProviderUnavailableError("Rate limit exceeded.")

    monkeypatch.setattr(
        "app.routers.transcriptions.generate_ai_notes",
        raise_rate_limit,
    )

    response = client.post(
        f"/recordings/{recording.id}/transcription/ai-notes",
        json={"note_type": "meeting", "language": "en"},
        headers=headers,
    )

    assert response.status_code == 503
    assert response.json() == {
        "detail": "AI service is temporarily unavailable."
    }


def test_create_note_from_transcript_triggers_knowledge_indexing(
    client,
    db_session,
    authenticated_user,
    temp_audio_storage,
    monkeypatch,
):
    user, headers = authenticated_user

    recording, _ = _seed_recording(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
    )

    _seed_transcription(
        db_session,
        recording_id=recording.id,
        status="completed",
        full_text="Discussed semantic search and RAG.",
    )

    indexed = []

    def fake_index_note(db, note_id, user_id):
        indexed.append((note_id, user_id))

    monkeypatch.setattr(
        "app.services.knowledge_service.index_note",
        fake_index_note,
    )

    response = client.post(
        f"/recordings/{recording.id}/notes",
        json={"mode": "full"},
        headers=headers,
    )

    assert response.status_code == 201

    body = response.json()

    assert indexed == [(body["id"], user["id"])]


def test_create_note_from_transcript_survives_indexing_failure(
    client,
    db_session,
    authenticated_user,
    temp_audio_storage,
    monkeypatch,
):
    user, headers = authenticated_user

    recording, _ = _seed_recording(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
    )

    _seed_transcription(
        db_session,
        recording_id=recording.id,
        status="completed",
        full_text="Discussed automatic indexing.",
    )

    def fail_index_note(db, note_id, user_id):
        raise RuntimeError("Embedding service unavailable")

    monkeypatch.setattr(
        "app.services.knowledge_service.index_note",
        fail_index_note,
    )

    response = client.post(
        f"/recordings/{recording.id}/notes",
        json={"mode": "full"},
        headers=headers,
    )

    assert response.status_code == 201

    saved_note = (
        db_session.query(Note)
        .filter(Note.id == response.json()["id"])
        .one()
    )

    assert saved_note.content == "Discussed automatic indexing."


def test_update_transcript_segment_triggers_reindexing(
    client,
    db_session,
    authenticated_user,
    temp_audio_storage,
    monkeypatch,
):
    user, headers = authenticated_user

    recording, _ = _seed_recording(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
    )

    _, segments = _seed_transcription(
        db_session,
        recording_id=recording.id,
        status="completed",
        full_text="Original sentence.",
        segments=[(0.0, 2.0, "Original sentence.")],
    )

    segment = segments[0]
    indexed = []

    def fake_index_transcript(db, recording_id, user_id):
        indexed.append((recording_id, user_id))

    monkeypatch.setattr(
        "app.services.knowledge_service.index_transcript",
        fake_index_transcript,
    )

    response = client.patch(
        f"/recordings/{recording.id}/transcription/segments/{segment.id}",
        json={"text": "Updated sentence."},
        headers=headers,
    )

    assert response.status_code == 200
    assert response.json()["text"] == "Updated sentence."
    assert indexed == [(recording.id, user["id"])]


def test_update_transcript_segment_survives_indexing_failure(
    client,
    db_session,
    authenticated_user,
    temp_audio_storage,
    monkeypatch,
):
    user, headers = authenticated_user

    recording, _ = _seed_recording(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
    )

    _, segments = _seed_transcription(
        db_session,
        recording_id=recording.id,
        status="completed",
        full_text="Original sentence.",
        segments=[(0.0, 2.0, "Original sentence.")],
    )

    segment = segments[0]

    def fail_index_transcript(db, recording_id, user_id):
        raise RuntimeError("Embedding service unavailable")

    monkeypatch.setattr(
        "app.services.knowledge_service.index_transcript",
        fail_index_transcript,
    )

    response = client.patch(
        f"/recordings/{recording.id}/transcription/segments/{segment.id}",
        json={"text": "Updated sentence."},
        headers=headers,
    )

    assert response.status_code == 200

    db_session.expire_all()

    updated_segment = (
        db_session.query(TranscriptSegment)
        .filter(TranscriptSegment.id == segment.id)
        .one()
    )

    assert updated_segment.text == "Updated sentence."


def test_export_transcription_txt_backward_compatibility(
    client,
    db_session,
    authenticated_user,
    temp_audio_storage,
):
    user, headers = authenticated_user

    recording, _ = _seed_recording(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Export Test",
    )
    _seed_transcription(
        db_session,
        recording_id=recording.id,
        full_text="Hello from VoiceNote.",
        segments=[(1.0, 3.0, "Hello from VoiceNote.")],
    )

    response = client.get(
        f"/recordings/{recording.id}/transcription/export",
        headers=headers,
    )

    assert response.status_code == 200
    assert response.text == "Hello from VoiceNote."
    assert "Export_Test_transcript.txt" in response.headers["content-disposition"]


def test_export_transcription_srt(
    client,
    db_session,
    authenticated_user,
    temp_audio_storage,
):
    user, headers = authenticated_user

    recording, _ = _seed_recording(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="SRT Test",
    )
    _seed_transcription(
        db_session,
        recording_id=recording.id,
        full_text="First line Second line",
        segments=[
            (5.5, 8.0, "Second line"),
            (1.0, 2.5, "First line"),
        ],
    )

    response = client.get(
        f"/recordings/{recording.id}/transcription/export?format=srt",
        headers=headers,
    )

    assert response.status_code == 200
    assert response.text == (
        "1\n"
        "00:00:01,000 --> 00:00:02,500\n"
        "First line\n\n"
        "2\n"
        "00:00:05,500 --> 00:00:08,000\n"
        "Second line"
    )
    assert "SRT_Test_transcript.srt" in response.headers["content-disposition"]


def test_export_transcription_vtt(
    client,
    db_session,
    authenticated_user,
    temp_audio_storage,
):
    user, headers = authenticated_user

    recording, _ = _seed_recording(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="VTT Test",
    )
    _seed_transcription(
        db_session,
        recording_id=recording.id,
        full_text="Hello from VoiceNote.",
        segments=[(1.0, 3.5, "Hello from VoiceNote.")],
    )

    response = client.get(
        f"/recordings/{recording.id}/transcription/export?format=vtt",
        headers=headers,
    )

    assert response.status_code == 200
    assert response.text == (
        "WEBVTT\n\n"
        "00:00:01.000 --> 00:00:03.500\n"
        "Hello from VoiceNote."
    )
    assert "VTT_Test_transcript.vtt" in response.headers["content-disposition"]


def test_export_transcription_rejects_invalid_format(
    client,
    db_session,
    authenticated_user,
    temp_audio_storage,
):
    user, headers = authenticated_user

    recording, _ = _seed_recording(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
    )

    response = client.get(
        f"/recordings/{recording.id}/transcription/export?format=pdf",
        headers=headers,
    )

    assert response.status_code == 422
    assert response.json() == {
        "detail": "Invalid export format. Choose txt, srt, or vtt."
    }


def test_export_subtitles_rejects_missing_segments(
    client,
    db_session,
    authenticated_user,
    temp_audio_storage,
):
    user, headers = authenticated_user

    recording, _ = _seed_recording(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
    )
    _seed_transcription(
        db_session,
        recording_id=recording.id,
        full_text="Transcript exists but has no segments.",
        segments=[],
    )

    response = client.get(
        f"/recordings/{recording.id}/transcription/export?format=srt",
        headers=headers,
    )

    assert response.status_code == 409
    assert response.json() == {
        "detail": "No transcript segments are available for subtitle export."
    }
