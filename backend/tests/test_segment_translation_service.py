"""Integration tests for segment-aligned translation service and persistence."""

from datetime import datetime, timezone
import io
import json
from urllib.error import HTTPError
from uuid import uuid4

import pytest

from app.core.config import settings
from app.models.recording import Recording
from app.models.transcript_segment import TranscriptSegment
from app.models.transcript_segment_translation import TranscriptSegmentTranslation
from app.models.transcription import Transcription
from app.services import azure_translation_service
from app.services.ai_errors import AIProviderTimeoutError
from app.services.segment_translation_service import (
    EmptyTranscriptSegmentsError,
    IncompleteTranslationsError,
    TranslationsNotFoundError,
    build_translated_export,
    get_transcription_translations,
    translate_transcription_segments,
)


class _FakeHttpResponse:
    def __init__(self, payload):
        self.payload = payload

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_val, exc_tb):
        return False

    def read(self):
        return json.dumps(self.payload).encode("utf-8")


def _seed_completed_transcription(
    db_session,
    *,
    user_id: int,
    temp_audio_storage,
    segments: list[tuple[float, float, str]],
) -> tuple[Recording, Transcription, list[TranscriptSegment]]:
    user_dir = temp_audio_storage / str(user_id)
    user_dir.mkdir(parents=True, exist_ok=True)
    audio_path = user_dir / f"{uuid4().hex}.wav"
    audio_path.write_bytes(b"RIFFmock-wave")

    recording = Recording(
        user_id=user_id,
        title="Multilingual Session",
        file_path=str(audio_path),
        duration=25.0,
        source="uploaded",
    )
    db_session.add(recording)
    db_session.flush()

    transcription = Transcription(
        recording_id=recording.id,
        requested_language="en-IN",
        language="en-IN",
        status="completed",
        full_text=" ".join(text.strip() for _, _, text in segments if text.strip()),
        completed_at=datetime(2026, 3, 10, 12, 0, tzinfo=timezone.utc),
    )
    db_session.add(transcription)
    db_session.flush()

    seg_rows = []
    for start_sec, end_sec, text in segments:
        row = TranscriptSegment(
            transcription_id=transcription.id,
            start_sec=start_sec,
            end_sec=end_sec,
            text=text,
        )
        db_session.add(row)
        seg_rows.append(row)

    db_session.commit()
    db_session.refresh(recording)
    db_session.refresh(transcription)
    for row in seg_rows:
        db_session.refresh(row)
    return recording, transcription, seg_rows


@pytest.fixture
def configured_translator(monkeypatch):
    monkeypatch.setattr(settings, "AZURE_TRANSLATOR_KEY", "test-translator-key")
    monkeypatch.setattr(
        settings,
        "AZURE_TRANSLATOR_ENDPOINT",
        "https://translator.example.test",
    )
    monkeypatch.setattr(settings, "AZURE_TRANSLATOR_REGION", "centralindia")


def test_segment_translation_preserves_timestamps_order_and_caches_per_language(
    db_session,
    create_authenticated_user,
    temp_audio_storage,
    monkeypatch,
    configured_translator,
):
    user, _ = create_authenticated_user()
    # Deliberately insert segments out of chronological order.
    recording, transcription, _ = _seed_completed_transcription(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        segments=[
            (5.0, 8.25, "Second chronological line."),
            (0.5, 2.75, "First chronological line."),
            (10.0, 12.0, "First chronological line."),
        ],
    )

    api_batches: list[list[str]] = []

    def fake_urlopen(request, timeout):
        payload = json.loads(request.data.decode("utf-8"))
        texts = [item["text"] for item in payload]
        api_batches.append(texts)
        to_lang = "hi" if "to=hi" in request.full_url else "gu"
        return _FakeHttpResponse(
            [
                {
                    "detectedLanguage": {"language": "en", "score": 1.0},
                    "translations": [{"text": f"[{to_lang}] {text}", "to": to_lang}],
                }
                for text in texts
            ]
        )

    monkeypatch.setattr(azure_translation_service, "urlopen", fake_urlopen)

    hi_result = translate_transcription_segments(
        db=db_session,
        recording_id=recording.id,
        transcription=transcription,
        target_language="hi",
    )

    # Deduplication within batch sends only the 2 distinct texts once.
    assert api_batches == [["First chronological line.", "Second chronological line."]]
    assert hi_result["translated_segment_count"] == 3
    assert hi_result["total_segment_count"] == 3
    assert hi_result["cached_segment_count"] == 0
    assert hi_result["source_language"] == "en"
    assert [(s["start_sec"], s["end_sec"], s["original_text"], s["translated_text"]) for s in hi_result["segments"]] == [
        (0.5, 2.75, "First chronological line.", "[hi] First chronological line."),
        (5.0, 8.25, "Second chronological line.", "[hi] Second chronological line."),
        (10.0, 12.0, "First chronological line.", "[hi] First chronological line."),
    ]

    # Second call for "hi" uses DB cache and makes zero API calls.
    cached_hi = translate_transcription_segments(
        db=db_session,
        recording_id=recording.id,
        transcription=transcription,
        target_language="hi",
    )
    assert len(api_batches) == 1
    assert cached_hi["cached_segment_count"] == 3
    assert cached_hi["segments"] == hi_result["segments"]

    # Translating into "gu" keeps "hi" rows intact and never alters original segments.
    gu_result = translate_transcription_segments(
        db=db_session,
        recording_id=recording.id,
        transcription=transcription,
        target_language="gu",
    )
    assert len(api_batches) == 2
    assert gu_result["target_language"] == "gu"

    db_session.expire_all()
    stored_segments = (
        db_session.query(TranscriptSegment)
        .filter(TranscriptSegment.transcription_id == transcription.id)
        .order_by(TranscriptSegment.start_sec)
        .all()
    )
    assert [s.text for s in stored_segments] == [
        "First chronological line.",
        "Second chronological line.",
        "First chronological line.",
    ]
    assert (
        db_session.query(TranscriptSegmentTranslation).count() == 6
    )

    stored_hi = get_transcription_translations(
        db=db_session,
        recording_id=recording.id,
        transcription=transcription,
        target_language="hi",
    )
    assert stored_hi["segments"] == hi_result["segments"]


def test_partial_batch_failure_persists_completed_batch_and_skips_on_retry(
    db_session,
    create_authenticated_user,
    temp_audio_storage,
    monkeypatch,
    configured_translator,
):
    user, _ = create_authenticated_user()
    recording, transcription, segs = _seed_completed_transcription(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        segments=[
            (0.0, 2.0, "Segment one."),
            (2.5, 4.5, "Segment two."),
            (5.0, 7.0, "Segment three."),
        ],
    )

    # Force batch_size=2 by replacing wrapper default via monkeypatch on iter_translation_batches.
    orig_iter = azure_translation_service.iter_translation_batches
    monkeypatch.setattr(
        "app.services.segment_translation_service.iter_translation_batches",
        lambda **kwargs: orig_iter(**kwargs, batch_size=2),
    )

    calls: list[list[str]] = []

    def flaky_urlopen(request, timeout):
        payload = json.loads(request.data.decode("utf-8"))
        texts = [item["text"] for item in payload]
        calls.append(texts)
        if len(calls) == 2:
            raise TimeoutError("Batch 2 timed out")
        return _FakeHttpResponse(
            [
                {
                    "detectedLanguage": {"language": "en", "score": 1.0},
                    "translations": [{"text": f"HI:{t}", "to": "hi"}],
                }
                for t in texts
            ]
        )

    monkeypatch.setattr(azure_translation_service, "urlopen", flaky_urlopen)

    with pytest.raises(AIProviderTimeoutError):
        translate_transcription_segments(
            db=db_session,
            recording_id=recording.id,
            transcription=transcription,
            target_language="hi",
        )

    assert calls == [["Segment one.", "Segment two."], ["Segment three."]]

    # Verify batch 1 rows were committed before batch 2 timed out.
    db_session.expire_all()
    saved_rows = (
        db_session.query(TranscriptSegmentTranslation)
        .filter(TranscriptSegmentTranslation.target_language == "hi")
        .all()
    )
    assert {r.segment_id for r in saved_rows} == {segs[0].id, segs[1].id}

    # Retry succeeds and sends ONLY the missing third segment.
    calls.clear()
    monkeypatch.setattr(
        azure_translation_service,
        "urlopen",
        lambda req, timeout: _FakeHttpResponse(
            [
                {
                    "detectedLanguage": {"language": "en", "score": 1.0},
                    "translations": [{"text": f"HI:{item['text']}", "to": "hi"}],
                }
                for item in json.loads(req.data.decode("utf-8"))
            ]
        ),
    )

    retry_res = translate_transcription_segments(
        db=db_session,
        recording_id=recording.id,
        transcription=transcription,
        target_language="hi",
    )
    assert retry_res["cached_segment_count"] == 2
    assert retry_res["translated_segment_count"] == 3
    assert retry_res["segments"][2]["translated_text"] == "HI:Segment three."


def test_segment_translation_empty_missing_and_cascade_delete(
    db_session,
    create_authenticated_user,
    temp_audio_storage,
    monkeypatch,
    configured_translator,
):
    user, _ = create_authenticated_user()
    rec_empty, tx_empty, _ = _seed_completed_transcription(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        segments=[],
    )

    with pytest.raises(EmptyTranscriptSegmentsError):
        translate_transcription_segments(
            db=db_session,
            recording_id=rec_empty.id,
            transcription=tx_empty,
            target_language="hi",
        )

    rec, tx, segs = _seed_completed_transcription(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        segments=[(0.0, 1.5, "Cascade check.")],
    )

    with pytest.raises(TranslationsNotFoundError):
        get_transcription_translations(
            db=db_session,
            recording_id=rec.id,
            transcription=tx,
            target_language="gu",
        )

    db_session.add(
        TranscriptSegmentTranslation(
            segment_id=segs[0].id,
            target_language="gu",
            source_language="en",
            translated_text="કાસ્કેડ તપાસ.",
        )
    )
    db_session.commit()
    assert db_session.query(TranscriptSegmentTranslation).count() == 1

    db_session.delete(segs[0])
    db_session.commit()
    assert db_session.query(TranscriptSegmentTranslation).count() == 0


def test_empty_and_whitespace_translations_excluded_from_count_and_rejected_on_export(
    db_session,
    create_authenticated_user,
    temp_audio_storage,
    monkeypatch,
    configured_translator,
):
    user, _ = create_authenticated_user()
    rec, tx, segs = _seed_completed_transcription(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        segments=[
            (0.0, 2.0, "First segment."),
            (2.5, 5.0, "Second segment."),
        ],
    )

    # Case 1: One segment valid, second segment stored as empty string ("") for Hindi.
    db_session.add_all(
        [
            TranscriptSegmentTranslation(
                segment_id=segs[0].id,
                target_language="hi",
                source_language="en",
                translated_text="पहला भाग।",
            ),
            TranscriptSegmentTranslation(
                segment_id=segs[1].id,
                target_language="hi",
                source_language="en",
                translated_text="",
            ),
            # Case 2: Both segments stored as whitespace-only for Gujarati.
            TranscriptSegmentTranslation(
                segment_id=segs[0].id,
                target_language="gu",
                source_language="en",
                translated_text="   ",
            ),
            TranscriptSegmentTranslation(
                segment_id=segs[1].id,
                target_language="gu",
                source_language="en",
                translated_text="\n\t ",
            ),
        ]
    )
    db_session.commit()

    hi_stored = get_transcription_translations(
        db=db_session,
        recording_id=rec.id,
        transcription=tx,
        target_language="hi",
    )
    assert hi_stored["translated_segment_count"] == 1
    assert hi_stored["cached_segment_count"] == 1
    assert hi_stored["total_segment_count"] == 2
    assert hi_stored["translated_text"] == "पहला भाग।"

    gu_stored = get_transcription_translations(
        db=db_session,
        recording_id=rec.id,
        transcription=tx,
        target_language="gu",
    )
    assert gu_stored["translated_segment_count"] == 0
    assert gu_stored["cached_segment_count"] == 0
    assert gu_stored["translated_text"] == ""

    for fmt in ("txt", "srt", "vtt"):
        with pytest.raises(IncompleteTranslationsError):
            build_translated_export(
                db=db_session,
                transcription=tx,
                target_language="hi",
                export_format=fmt,
            )
        with pytest.raises(IncompleteTranslationsError):
            build_translated_export(
                db=db_session,
                transcription=tx,
                target_language="gu",
                export_format=fmt,
            )

    # Retrying translation treats empty/whitespace rows as uncached without discarding valid ones.
    sent_texts: list[list[str]] = []

    def fake_urlopen(request, timeout):
        payload = json.loads(request.data.decode("utf-8"))
        texts = [item["text"] for item in payload]
        sent_texts.append(texts)
        return _FakeHttpResponse(
            [
                {
                    "detectedLanguage": {"language": "en", "score": 1.0},
                    "translations": [{"text": f"HI:{item}", "to": "hi"}],
                }
                for item in texts
            ]
        )

    monkeypatch.setattr(azure_translation_service, "urlopen", fake_urlopen)

    repaired = translate_transcription_segments(
        db=db_session,
        recording_id=rec.id,
        transcription=tx,
        target_language="hi",
    )
    assert sent_texts == [["Second segment."]]
    assert repaired["cached_segment_count"] == 1
    assert repaired["translated_segment_count"] == 2

    srt_output = build_translated_export(
        db=db_session,
        transcription=tx,
        target_language="hi",
        export_format="srt",
    )
    assert "00:00:00,000 --> 00:00:02,000\nपहला भाग।" in srt_output
    assert "00:00:02,500 --> 00:00:05,000\nHI:Second segment." in srt_output
    assert (
        build_translated_export(
            db=db_session,
            transcription=tx,
            target_language="hi",
            export_format="txt",
        )
        == "पहला भाग। HI:Second segment."
    )


def test_force_refresh_updates_existing_rows_without_touching_other_languages(
    db_session,
    create_authenticated_user,
    temp_audio_storage,
    monkeypatch,
    configured_translator,
):
    user, _ = create_authenticated_user()
    rec, tx, segs = _seed_completed_transcription(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        segments=[
            (0.0, 2.0, "Alpha phrase."),
            (2.5, 4.5, "Beta phrase."),
        ],
    )

    api_batches: list[list[str]] = []
    version = {"prefix": "v1"}

    def fake_urlopen(request, timeout):
        payload = json.loads(request.data.decode("utf-8"))
        texts = [item["text"] for item in payload]
        api_batches.append(texts)
        to_lang = "hi" if "to=hi" in request.full_url else "gu"
        return _FakeHttpResponse(
            [
                {
                    "detectedLanguage": {"language": "en", "score": 1.0},
                    "translations": [
                        {"text": f"{to_lang}-{version['prefix']}:{text}", "to": to_lang}
                    ],
                }
                for text in texts
            ]
        )

    monkeypatch.setattr(azure_translation_service, "urlopen", fake_urlopen)

    # 1. Translate into Hindi and Gujarati initially.
    initial_hi = translate_transcription_segments(
        db=db_session,
        recording_id=rec.id,
        transcription=tx,
        target_language="hi",
    )
    assert api_batches == [["Alpha phrase.", "Beta phrase."]]
    assert [s["translated_text"] for s in initial_hi["segments"]] == [
        "hi-v1:Alpha phrase.",
        "hi-v1:Beta phrase.",
    ]

    initial_gu = translate_transcription_segments(
        db=db_session,
        recording_id=rec.id,
        transcription=tx,
        target_language="gu",
    )
    assert [s["translated_text"] for s in initial_gu["segments"]] == [
        "gu-v1:Alpha phrase.",
        "gu-v1:Beta phrase.",
    ]

    hi_row_ids_before = {
        row.segment_id: row.id
        for row in db_session.query(TranscriptSegmentTranslation)
        .filter(TranscriptSegmentTranslation.target_language == "hi")
        .all()
    }
    assert len(hi_row_ids_before) == 2

    # 2. Re-translate Hindi with force_refresh=True.
    api_batches.clear()
    version["prefix"] = "v2"

    refreshed_hi = translate_transcription_segments(
        db=db_session,
        recording_id=rec.id,
        transcription=tx,
        target_language="hi",
        force_refresh=True,
    )

    # 3-6. All non-empty segments are resent, cached_segment_count == 0, rows updated in place.
    assert api_batches == [["Alpha phrase.", "Beta phrase."]]
    assert refreshed_hi["cached_segment_count"] == 0
    assert refreshed_hi["translated_segment_count"] == 2
    assert [s["translated_text"] for s in refreshed_hi["segments"]] == [
        "hi-v2:Alpha phrase.",
        "hi-v2:Beta phrase.",
    ]

    db_session.expire_all()
    hi_rows_after = (
        db_session.query(TranscriptSegmentTranslation)
        .filter(
            TranscriptSegmentTranslation.segment_id.in_([segs[0].id, segs[1].id]),
            TranscriptSegmentTranslation.target_language == "hi",
        )
        .all()
    )
    assert {row.segment_id: row.id for row in hi_rows_after} == hi_row_ids_before
    assert {row.segment_id: row.translated_text for row in hi_rows_after} == {
        segs[0].id: "hi-v2:Alpha phrase.",
        segs[1].id: "hi-v2:Beta phrase.",
    }

    # 7. Gujarati translations remain untouched.
    gu_after = get_transcription_translations(
        db=db_session,
        recording_id=rec.id,
        transcription=tx,
        target_language="gu",
    )
    assert [s["translated_text"] for s in gu_after["segments"]] == [
        "gu-v1:Alpha phrase.",
        "gu-v1:Beta phrase.",
    ]
    assert db_session.query(TranscriptSegmentTranslation).count() == 4
