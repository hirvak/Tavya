"""Transcript segment search integration tests (Phase 8.1.3 Batch 2)."""

from datetime import datetime, timedelta, timezone

from app.models.recording import Recording
from app.models.transcript_segment import TranscriptSegment
from app.models.transcription import Transcription


def _seed_recording_with_segments(
    db_session,
    *,
    user_id: int,
    title: str,
    status: str = "completed",
    language: str | None = "en-IN",
    created_at: datetime | None = None,
    segments: list[tuple[float, float, str]] | None = None,
) -> tuple[Recording, Transcription, list[TranscriptSegment]]:
    """Insert Recording, Transcription, and TranscriptSegment rows directly in DB."""
    recording = Recording(
        user_id=user_id,
        title=title,
        file_path=f"/virtual/test/{user_id}/{title.lower().replace(' ', '_')}.wav",
        duration=12.5,
        source="uploaded",
        created_at=created_at or datetime(2026, 1, 1, 12, 0, 0, tzinfo=timezone.utc),
    )
    db_session.add(recording)
    db_session.flush()

    segment_rows = segments or []
    full_text = " ".join(text for _, _, text in segment_rows) if status == "completed" else None

    transcription = Transcription(
        recording_id=recording.id,
        requested_language=language,
        language=language if status == "completed" else None,
        status=status,
        full_text=full_text,
    )
    db_session.add(transcription)
    db_session.flush()

    created_segments = []
    for start_sec, end_sec, text in segment_rows:
        seg = TranscriptSegment(
            transcription_id=transcription.id,
            start_sec=start_sec,
            end_sec=end_sec,
            text=text,
        )
        db_session.add(seg)
        created_segments.append(seg)

    db_session.commit()
    db_session.refresh(recording)
    db_session.refresh(transcription)
    for seg in created_segments:
        db_session.refresh(seg)

    return recording, transcription, created_segments


def test_s1_valid_multilingual_search_and_nfc_normalization(
    client,
    db_session,
    authenticated_user,
):
    user, headers = authenticated_user
    t0 = datetime(2026, 1, 10, 9, 0, 0, tzinfo=timezone.utc)

    en_rec, _, en_segs = _seed_recording_with_segments(
        db_session,
        user_id=user["id"],
        title="English Standup",
        language="en-IN",
        created_at=t0,
        segments=[
            (0.5, 3.25, "Discussed Architecture Milestones and Caf\u00e9 sync."),
        ],
    )
    hi_rec, _, hi_segs = _seed_recording_with_segments(
        db_session,
        user_id=user["id"],
        title="Hindi Review",
        language="hi-IN",
        created_at=t0 + timedelta(minutes=5),
        segments=[
            (1.0, 4.0, "\u0928\u092e\u0938\u094d\u0924\u0947 \u0926\u0941\u0928\u093f\u092f\u093e \u0914\u0930 \u092a\u0930\u093f\u092f\u094b\u091c\u0928\u093e \u092f\u094b\u091c\u0928\u093e"),
        ],
    )
    gu_rec, _, gu_segs = _seed_recording_with_segments(
        db_session,
        user_id=user["id"],
        title="Gujarati Notes",
        language="gu-IN",
        created_at=t0 + timedelta(minutes=10),
        segments=[
            (2.5, 6.75, "\u0a95\u0ac7\u0aae \u0a9b\u0acb \u0aae\u0abf\u0aa4\u0acd\u0ab0\u0acb \u0a86\u0a9c\u0aa8\u0ac0 \u0aac\u0ac8\u0aa0\u0a95"),
        ],
    )

    # Case-insensitive English search + verify exact response contract
    en_resp = client.get(
        "/search/segments",
        params={"q": "milestones"},
        headers=headers,
    )
    assert en_resp.status_code == 200
    en_body = en_resp.json()
    assert en_body == {
        "items": [
            {
                "recording_id": en_rec.id,
                "recording_title": "English Standup",
                "segment_id": en_segs[0].id,
                "start_sec": 0.5,
                "end_sec": 3.25,
                "text": "Discussed Architecture Milestones and Caf\u00e9 sync.",
                "language": "en-IN",
            }
        ],
        "total": 1,
        "page": 1,
        "page_size": 20,
    }

    # NFD query 'cafe\u0301' normalizes to NFC 'caf\u00e9' and matches NFC segment text
    nfd_resp = client.get(
        "/search/segments",
        params={"q": "  cafe\u0301  "},
        headers=headers,
    )
    assert nfd_resp.status_code == 200
    assert nfd_resp.json()["total"] == 1
    assert nfd_resp.json()["items"][0]["segment_id"] == en_segs[0].id

    # Hindi search
    hi_resp = client.get(
        "/search/segments",
        params={"q": "\u092a\u0930\u093f\u092f\u094b\u091c\u0928\u093e"},
        headers=headers,
    )
    assert hi_resp.status_code == 200
    assert hi_resp.json()["total"] == 1
    assert hi_resp.json()["items"][0]["recording_id"] == hi_rec.id
    assert hi_resp.json()["items"][0]["segment_id"] == hi_segs[0].id
    assert hi_resp.json()["items"][0]["language"] == "hi-IN"

    # Gujarati search
    gu_resp = client.get(
        "/search/segments",
        params={"q": "\u0aae\u0abf\u0aa4\u0acd\u0ab0\u0acb"},
        headers=headers,
    )
    assert gu_resp.status_code == 200
    assert gu_resp.json()["total"] == 1
    assert gu_resp.json()["items"][0]["recording_id"] == gu_rec.id
    assert gu_resp.json()["items"][0]["segment_id"] == gu_segs[0].id
    assert gu_resp.json()["items"][0]["language"] == "gu-IN"


def test_s2_completed_only_filtering(client, db_session, authenticated_user):
    user, headers = authenticated_user
    t0 = datetime(2026, 1, 11, 10, 0, 0, tzinfo=timezone.utc)

    for idx, status in enumerate(("pending", "processing", "failed")):
        _seed_recording_with_segments(
            db_session,
            user_id=user["id"],
            title=f"Incomplete {status}",
            status=status,
            created_at=t0 + timedelta(minutes=idx),
            segments=[(0.0, 2.0, f"Status keyword {status} check")],
        )

    completed_rec, _, completed_segs = _seed_recording_with_segments(
        db_session,
        user_id=user["id"],
        title="Completed Rec",
        status="completed",
        created_at=t0 + timedelta(minutes=10),
        segments=[(1.0, 4.0, "Status keyword completed check")],
    )

    resp = client.get(
        "/search/segments",
        params={"q": "Status keyword"},
        headers=headers,
    )
    assert resp.status_code == 200
    body = resp.json()
    assert body["total"] == 1
    assert len(body["items"]) == 1
    assert body["items"][0]["recording_id"] == completed_rec.id
    assert body["items"][0]["segment_id"] == completed_segs[0].id


def test_s3_pagination_and_deterministic_ordering(
    client,
    db_session,
    authenticated_user,
):
    user, headers = authenticated_user
    t_older = datetime(2026, 1, 12, 8, 0, 0, tzinfo=timezone.utc)
    t_newer = datetime(2026, 1, 12, 9, 0, 0, tzinfo=timezone.utc)

    older_rec, _, older_segs = _seed_recording_with_segments(
        db_session,
        user_id=user["id"],
        title="Older Call",
        created_at=t_older,
        segments=[
            (10.0, 12.0, "release blocker third"),
            (1.0, 3.0, "release blocker first in older"),
            (20.0, 22.0, "unrelated segment"),
        ],
    )
    newer_rec, _, newer_segs = _seed_recording_with_segments(
        db_session,
        user_id=user["id"],
        title="Newer Call",
        created_at=t_newer,
        segments=[
            (8.0, 10.0, "release blocker second in newer"),
            (2.0, 4.0, "release blocker first in newer"),
        ],
    )

    # Expected global order: newer_rec (start 2.0, 8.0), then older_rec (start 1.0, 10.0)
    expected_ordered_ids = [
        newer_segs[1].id,
        newer_segs[0].id,
        older_segs[1].id,
        older_segs[0].id,
    ]

    page1 = client.get(
        "/search/segments",
        params={"q": "release blocker", "page": 1, "page_size": 2},
        headers=headers,
    )
    assert page1.status_code == 200
    b1 = page1.json()
    assert b1["total"] == 4
    assert b1["page"] == 1
    assert b1["page_size"] == 2
    assert [item["segment_id"] for item in b1["items"]] == expected_ordered_ids[:2]
    assert all(item["recording_id"] == newer_rec.id for item in b1["items"])

    page2 = client.get(
        "/search/segments",
        params={"q": "release blocker", "page": 2, "page_size": 2},
        headers=headers,
    )
    assert page2.status_code == 200
    b2 = page2.json()
    assert b2["total"] == 4
    assert b2["page"] == 2
    assert b2["page_size"] == 2
    assert [item["segment_id"] for item in b2["items"]] == expected_ordered_ids[2:]
    assert all(item["recording_id"] == older_rec.id for item in b2["items"])

    page3 = client.get(
        "/search/segments",
        params={"q": "release blocker", "page": 3, "page_size": 2},
        headers=headers,
    )
    assert page3.status_code == 200
    b3 = page3.json()
    assert b3["total"] == 4
    assert b3["page"] == 3
    assert b3["items"] == []


def test_s4_empty_results_and_invalid_parameters(
    client,
    db_session,
    authenticated_user,
):
    user, headers = authenticated_user
    _seed_recording_with_segments(
        db_session,
        user_id=user["id"],
        title="Sample Rec",
        segments=[(0.0, 2.0, "Quarterly budget planning session.")],
    )

    # No-match query
    no_match = client.get(
        "/search/segments",
        params={"q": "nonexistentkeyword999"},
        headers=headers,
    )
    assert no_match.status_code == 200
    assert no_match.json() == {
        "items": [],
        "total": 0,
        "page": 1,
        "page_size": 20,
    }

    # Missing q parameter -> 422
    assert client.get("/search/segments", headers=headers).status_code == 422

    # Empty q -> 422
    assert client.get("/search/segments", params={"q": ""}, headers=headers).status_code == 422

    # Whitespace-only q -> 422 with explicit detail
    ws_resp = client.get("/search/segments", params={"q": "   "}, headers=headers)
    assert ws_resp.status_code == 422
    assert ws_resp.json() == {"detail": "Search query cannot be empty."}

    # Query exceeding max_length=200 -> 422
    too_long = client.get(
        "/search/segments",
        params={"q": "a" * 201},
        headers=headers,
    )
    assert too_long.status_code == 422

    # Invalid page / page_size bounds -> 422
    assert client.get(
        "/search/segments",
        params={"q": "budget", "page": 0},
        headers=headers,
    ).status_code == 422
    assert client.get(
        "/search/segments",
        params={"q": "budget", "page_size": 0},
        headers=headers,
    ).status_code == 422
    assert client.get(
        "/search/segments",
        params={"q": "budget", "page_size": 101},
        headers=headers,
    ).status_code == 422

    # Unauthenticated request -> 401
    unauth = client.get("/search/segments", params={"q": "budget"})
    assert unauth.status_code == 401
    assert unauth.headers.get("www-authenticate") == "Bearer"


def test_s5_sql_like_wildcard_escaping(client, db_session, authenticated_user):
    user, headers = authenticated_user
    t0 = datetime(2026, 1, 13, 12, 0, 0, tzinfo=timezone.utc)

    _, _, seg_pct = _seed_recording_with_segments(
        db_session,
        user_id=user["id"],
        title="Percent Case",
        created_at=t0,
        segments=[(0.0, 2.0, "Coverage reached 100% today.")],
    )
    _, _, seg_under = _seed_recording_with_segments(
        db_session,
        user_id=user["id"],
        title="Underscore Case",
        created_at=t0 + timedelta(minutes=1),
        segments=[(0.0, 2.0, "Check file_name_v2 in repo.")],
    )
    _, _, seg_slash = _seed_recording_with_segments(
        db_session,
        user_id=user["id"],
        title="Backslash Case",
        created_at=t0 + timedelta(minutes=2),
        segments=[(0.0, 2.0, "Open C:\\archive\\notes folder.")],
    )
    _seed_recording_with_segments(
        db_session,
        user_id=user["id"],
        title="Noise Case",
        created_at=t0 + timedelta(minutes=3),
        segments=[(0.0, 2.0, "Reached 1000 filenamev2 C:archivenotes.")],
    )

    pct_resp = client.get("/search/segments", params={"q": "100%"}, headers=headers)
    assert pct_resp.status_code == 200
    assert [i["segment_id"] for i in pct_resp.json()["items"]] == [seg_pct[0].id]

    under_resp = client.get("/search/segments", params={"q": "file_name_v2"}, headers=headers)
    assert under_resp.status_code == 200
    assert [i["segment_id"] for i in under_resp.json()["items"]] == [seg_under[0].id]

    slash_resp = client.get("/search/segments", params={"q": "\\archive\\"}, headers=headers)
    assert slash_resp.status_code == 200
    assert [i["segment_id"] for i in slash_resp.json()["items"]] == [seg_slash[0].id]


def test_s6_cross_user_search_isolation(
    client,
    db_session,
    authenticated_user,
    second_authenticated_user,
):
    user_a, headers_a = authenticated_user
    user_b, headers_b = second_authenticated_user

    rec_a, _, segs_a = _seed_recording_with_segments(
        db_session,
        user_id=user_a["id"],
        title="User A Confidential Recording",
        segments=[
            (0.0, 3.0, "SharedToken AlphaOnly secret briefing."),
            (3.5, 6.0, "SharedToken common phrase A."),
        ],
    )
    rec_b, _, segs_b = _seed_recording_with_segments(
        db_session,
        user_id=user_b["id"],
        title="User B Confidential Recording",
        segments=[
            (0.0, 3.0, "SharedToken BetaOnly private notes."),
        ],
    )

    # User B searching common token sees only User B's segment
    resp_b_common = client.get(
        "/search/segments",
        params={"q": "SharedToken"},
        headers=headers_b,
    )
    assert resp_b_common.status_code == 200
    assert resp_b_common.json()["total"] == 1
    assert [i["recording_id"] for i in resp_b_common.json()["items"]] == [rec_b.id]
    assert [i["segment_id"] for i in resp_b_common.json()["items"]] == [segs_b[0].id]

    # User B searching User A's unique token gets 0 results
    resp_b_alpha = client.get(
        "/search/segments",
        params={"q": "AlphaOnly"},
        headers=headers_b,
    )
    assert resp_b_alpha.status_code == 200
    assert resp_b_alpha.json()["total"] == 0
    assert resp_b_alpha.json()["items"] == []

    # User A sees only User A's 2 segments
    resp_a_common = client.get(
        "/search/segments",
        params={"q": "SharedToken"},
        headers=headers_a,
    )
    assert resp_a_common.status_code == 200
    assert resp_a_common.json()["total"] == 2
    assert all(i["recording_id"] == rec_a.id for i in resp_a_common.json()["items"])
    assert {i["segment_id"] for i in resp_a_common.json()["items"]} == {
        segs_a[0].id,
        segs_a[1].id,
    }
