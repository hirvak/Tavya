"""Transcription worker integration tests against voicenote_test (Phase 8.1.5 Batch 1)."""

from datetime import datetime, timedelta, timezone
from pathlib import Path
from uuid import uuid4

import pytest

from app.core.config import settings
from app.core.constants import MAX_RETRIES
from app.models.recording import Recording
from app.models.transcript_segment import TranscriptSegment
from app.models.transcription import Transcription
from app.worker import transcription_worker
from app.worker.transcription_worker import (
    claim_next_job,
    process_pending_item_indexing,
    process_transcription,
    recover_interrupted_jobs,
    run_worker,
)


def _create_recording_and_job(
    db_session,
    *,
    user_id: int,
    temp_audio_storage: Path,
    title: str = "Worker Sample",
    status: str = "pending",
    requested_language: str | None = "en-IN",
    created_at: datetime | None = None,
    processing_started_at: datetime | None = None,
    error_message: str | None = None,
    full_text: str | None = None,
    retry_count: int = 0,
    enable_diarization: bool = False,
    segments: list[tuple[float, float, str]] | None = None,
    write_audio_file: bool = True,
) -> tuple[Recording, Transcription, Path]:
    """Create a Recording with an isolated test audio file and a Transcription row."""
    user_dir = temp_audio_storage / str(user_id)
    user_dir.mkdir(parents=True, exist_ok=True)
    audio_path = user_dir / f"{uuid4().hex}.wav"
    if write_audio_file:
        audio_path.write_bytes(b"RIFF\x24\x00\x00\x00WAVEfmt worker-test-audio")

    recording = Recording(
        user_id=user_id,
        title=title,
        file_path=str(audio_path),
        duration=8.5,
        source="uploaded",
        created_at=created_at or datetime(2026, 3, 1, 10, 0, 0, tzinfo=timezone.utc),
    )
    db_session.add(recording)
    db_session.flush()

    transcription = Transcription(
        recording_id=recording.id,
        requested_language=requested_language,
        enable_diarization=enable_diarization,
        status=status,
        created_at=created_at or datetime(2026, 3, 1, 10, 0, 0, tzinfo=timezone.utc),
        processing_started_at=processing_started_at,
        error_message=error_message,
        full_text=full_text,
        retry_count=retry_count,
    )
    db_session.add(transcription)
    db_session.flush()

    for start_sec, end_sec, text in segments or []:
        db_session.add(
            TranscriptSegment(
                transcription_id=transcription.id,
                start_sec=start_sec,
                end_sec=end_sec,
                text=text,
            )
        )

    db_session.commit()
    db_session.refresh(recording)
    db_session.refresh(transcription)
    return recording, transcription, audio_path


def _processing_temp_files(temp_audio_storage: Path) -> list[Path]:
    processing_dir = temp_audio_storage / "_processing"
    if not processing_dir.exists():
        return []
    return list(processing_dir.iterdir())


@pytest.fixture(autouse=True)
def _mock_single_audio_chunk(monkeypatch):
    """Keep worker integration tests independent of FFprobe/FFmpeg chunk generation."""

    def _split_audio_into_one_chunk(
        audio_file_path,
        output_dir,
        chunk_duration=None,
    ):
        chunk_dir = Path(output_dir)
        chunk_dir.mkdir(parents=True, exist_ok=True)
        chunk_path = chunk_dir / "chunk_0000.wav"
        chunk_path.write_bytes(b"RIFFmock-worker-chunk")
        return [
            {
                "chunk_index": 0,
                "start_sec": 0.0,
                "end_sec": 8.5,
                "file_path": str(chunk_path),
            }
        ]

    monkeypatch.setattr(
        transcription_worker,
        "split_audio_into_chunks",
        _split_audio_into_one_chunk,
    )


def test_w1_claim_next_job_empty_queue_fifo_and_skips_non_pending(
    db_session,
    authenticated_user,
    temp_audio_storage,
):
    user, _ = authenticated_user
    t0 = datetime(2026, 3, 2, 9, 0, 0, tzinfo=timezone.utc)

    # Empty queue returns None
    assert claim_next_job() is None

    # Older non-pending jobs must never be claimed
    _, active_proc, _ = _create_recording_and_job(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Already Processing",
        status="processing",
        created_at=t0,
        processing_started_at=t0,
    )
    _, completed_job, _ = _create_recording_and_job(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Already Completed",
        status="completed",
        created_at=t0 + timedelta(minutes=1),
        full_text="Finished text",
    )
    _, failed_job, _ = _create_recording_and_job(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Already Failed",
        status="failed",
        created_at=t0 + timedelta(minutes=2),
        error_message="Prior failure",
    )

    # Newer pending job created before older pending check ensures FIFO by created_at
    _, pending_second, _ = _create_recording_and_job(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Second Pending",
        status="pending",
        created_at=t0 + timedelta(minutes=10),
    )
    _, pending_first, _ = _create_recording_and_job(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="First Pending",
        status="pending",
        created_at=t0 + timedelta(minutes=5),
        error_message="Stale retry note",
    )

    claimed_1 = claim_next_job()
    assert claimed_1 == pending_first.id

    db_session.expire_all()
    row_1 = db_session.query(Transcription).filter(Transcription.id == pending_first.id).one()
    assert row_1.status == "processing"
    assert row_1.processing_started_at is not None
    assert row_1.error_message is None

    claimed_2 = claim_next_job()
    assert claimed_2 == pending_second.id

    # No more pending jobs remain; processing/completed/failed rows stay untouched
    assert claim_next_job() is None

    db_session.expire_all()
    assert db_session.query(Transcription).filter(Transcription.id == active_proc.id).one().status == "processing"
    assert db_session.query(Transcription).filter(Transcription.id == completed_job.id).one().status == "completed"
    assert db_session.query(Transcription).filter(Transcription.id == failed_job.id).one().status == "failed"


def test_w2_claim_next_job_skip_locked_with_two_independent_sessions(
    db_session,
    worker_session_factory,
    authenticated_user,
    temp_audio_storage,
):
    user, _ = authenticated_user
    t0 = datetime(2026, 3, 3, 9, 0, 0, tzinfo=timezone.utc)

    _, job_1, _ = _create_recording_and_job(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Locked Job",
        status="pending",
        created_at=t0,
    )
    _, job_2, _ = _create_recording_and_job(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Second Available Job",
        status="pending",
        created_at=t0 + timedelta(minutes=1),
    )

    lock_session = worker_session_factory()
    try:
        # Hold a PostgreSQL FOR UPDATE row lock on job_1 without committing
        locked_row = (
            lock_session.query(Transcription)
            .filter(Transcription.status == "pending")
            .order_by(Transcription.created_at.asc())
            .with_for_update(skip_locked=True)
            .first()
        )
        assert locked_row is not None
        assert locked_row.id == job_1.id

        # Second independent worker session skips locked job_1 and claims job_2 without blocking
        claimed_while_locked = claim_next_job()
        assert claimed_while_locked == job_2.id

        # With only locked job_1 remaining pending, claim_next_job returns None without waiting
        assert claim_next_job() is None
    finally:
        lock_session.rollback()
        lock_session.close()

    # Once lock_session releases job_1, claim_next_job claims job_1
    assert claim_next_job() == job_1.id


def test_w3_process_transcription_success_persists_segments_and_cleans_temp_wav(
    client,
    db_session,
    authenticated_user,
    temp_audio_storage,
    monkeypatch,
):
    user, headers = authenticated_user
    user_dir = temp_audio_storage / str(user["id"])
    user_dir.mkdir(parents=True, exist_ok=True)
    source_path = user_dir / f"{uuid4().hex}.mp3"
    source_path.write_bytes(b"ID3mock-source-mp3")

    recording = Recording(
        user_id=user["id"],
        title="Sprint Sync",
        file_path=str(source_path),
        duration=15.0,
        source="uploaded",
    )
    db_session.add(recording)
    db_session.commit()
    db_session.refresh(recording)

    create_resp = client.post(
        f"/recordings/{recording.id}/transcribe",
        json={"language": "hi-IN"},
        headers=headers,
    )
    assert create_resp.status_code == 202
    transcription_id = create_resp.json()["id"]

    recorded_calls = {}

    def _mock_convert_to_wav(*, source_path, output_path):
        assert Path(source_path) == Path(recording.file_path)
        assert Path(output_path).parent == (temp_audio_storage / "_processing")
        assert Path(output_path).suffix == ".wav"

        Path(output_path).parent.mkdir(parents=True, exist_ok=True)
        Path(output_path).write_bytes(b"RIFFmock-converted-pcm16")

        recorded_calls["temp_wav"] = Path(output_path)
        return Path(output_path)

    def _mock_split_audio_into_chunks(
        audio_file_path,
        output_dir,
        chunk_duration=None,
    ):
        assert Path(audio_file_path) == recorded_calls["temp_wav"]

        chunk_dir = Path(output_dir)
        chunk_dir.mkdir(parents=True, exist_ok=True)

        chunk_path = chunk_dir / "chunk_0000.wav"
        chunk_path.write_bytes(b"RIFFmock-chunk-audio")

        recorded_calls["chunk"] = chunk_path

        return [
            {
                "chunk_index": 0,
                "start_sec": 0.0,
                "end_sec": 15.0,
                "file_path": str(chunk_path),
            }
        ]

    def _mock_transcribe_audio(*, audio_file_path, language):
        assert Path(audio_file_path) == recorded_calls["chunk"]
        assert Path(audio_file_path).is_file()
        assert language == "hi-IN"

        return {
            "language": "hi-IN",
            "detected_languages": ["hi-IN"],
            "full_text": "Namaste duniya. Sprint review.",
            "segments": [
                {"start": 0.0, "end": 1.8, "text": "Namaste duniya."},
                {"start": 2.0, "end": 4.25, "text": "Sprint review."},
            ],
        }

    monkeypatch.setattr(
        "app.worker.transcription_worker.convert_to_wav",
        _mock_convert_to_wav,
    )
    monkeypatch.setattr(
        "app.worker.transcription_worker.split_audio_into_chunks",
        _mock_split_audio_into_chunks,
    )
    monkeypatch.setattr(
        "app.worker.transcription_worker.transcribe_audio",
        _mock_transcribe_audio,
    )

    claimed_id = claim_next_job()
    assert claimed_id == transcription_id

    process_transcription(claimed_id)

    db_session.expire_all()
    job = db_session.query(Transcription).filter(Transcription.id == transcription_id).one()
    assert job.status == "completed"
    assert job.requested_language == "hi-IN"
    assert job.language == "hi-IN"
    assert job.full_text == "Namaste duniya. Sprint review."
    assert job.error_message is None
    assert job.processing_started_at is None
    assert job.completed_at is not None

    segments = (
        db_session.query(TranscriptSegment)
        .filter(TranscriptSegment.transcription_id == transcription_id)
        .order_by(TranscriptSegment.start_sec.asc())
        .all()
    )
    assert [(s.start_sec, s.end_sec, s.text) for s in segments] == [
        (0.0, 1.8, "Namaste duniya."),
        (2.0, 4.25, "Sprint review."),
    ]

    assert not recorded_calls["temp_wav"].exists()
    assert _processing_temp_files(temp_audio_storage) == []

    # Verify completed result is exposed cleanly through the API
    get_resp = client.get(f"/recordings/{recording.id}/transcription", headers=headers)
    assert get_resp.status_code == 200
    body = get_resp.json()
    assert body["status"] == "completed"
    assert body["full_text"] == "Namaste duniya. Sprint review."
    assert len(body["segments"]) == 2


def test_w23_process_transcription_triggers_knowledge_indexing(
    db_session,
    ai_unlocked_user,
    temp_audio_storage,
    monkeypatch,
):
    user, _ = ai_unlocked_user

    recording, job, audio_path = _create_recording_and_job(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Knowledge Indexing Test",
        status="pending",
    )

    recorded_calls = {}

    def mock_convert_to_wav(*, source_path, output_path):
        Path(output_path).parent.mkdir(parents=True, exist_ok=True)
        Path(output_path).write_bytes(b"RIFFmock-audio")
        return Path(output_path)

    def mock_transcribe_audio(*, audio_file_path, language):
        return {
            "language": "en-IN",
            "detected_languages": ["en-IN"],
            "full_text": "This is a knowledge indexing test.",
            "segments": [
                {
                    "start": 0.0,
                    "end": 2.0,
                    "text": "This is a knowledge indexing test.",
                }
            ],
        }

    from app.services import embedding_service, knowledge_service

    real_prepare = knowledge_service._prepare_transcript_embeddings

    def tracked_prepare_transcript(db, recording_id, user_id):
        recorded_calls["recording_id"] = recording_id
        recorded_calls["user_id"] = user_id
        return real_prepare(db, recording_id, user_id)

    monkeypatch.setattr(
        transcription_worker,
        "convert_to_wav",
        mock_convert_to_wav,
    )
    monkeypatch.setattr(
        transcription_worker,
        "transcribe_audio",
        mock_transcribe_audio,
    )
    monkeypatch.setattr(
        knowledge_service,
        "_prepare_transcript_embeddings",
        tracked_prepare_transcript,
    )
    monkeypatch.setattr(
        embedding_service,
        "generate_embeddings_batch",
        lambda texts, **_kw: [[0.01] * 3072 for _ in texts],
    )
    monkeypatch.setattr(
        knowledge_service,
        "generate_embeddings_batch",
        lambda texts, **_kw: [[0.01] * 3072 for _ in texts],
    )

    claimed_id = claim_next_job()
    assert claimed_id == job.id

    process_transcription(claimed_id)

    db_session.expire_all()

    completed_job = (
        db_session.query(Transcription)
        .filter(Transcription.id == job.id)
        .one()
    )

    # Transcription completion queues indexing cleanly without blocking on Azure OpenAI.
    assert completed_job.status == "completed"
    assert completed_job.indexing_status == "pending"
    assert recorded_calls == {}

    assert process_pending_item_indexing() is True
    db_session.expire_all()
    db_session.refresh(completed_job)
    assert completed_job.indexing_status == "completed"
    assert recorded_calls == {
        "recording_id": recording.id,
        "user_id": user["id"],
    }


def test_w24_process_transcription_survives_knowledge_indexing_failure(
    db_session,
    ai_unlocked_user,
    temp_audio_storage,
    monkeypatch,
):
    user, _ = ai_unlocked_user

    recording, job, audio_path = _create_recording_and_job(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Knowledge Indexing Failure Test",
        status="pending",
    )

    def mock_convert_to_wav(*, source_path, output_path):
        Path(output_path).parent.mkdir(parents=True, exist_ok=True)
        Path(output_path).write_bytes(b"RIFFmock-audio")
        return Path(output_path)

    def mock_transcribe_audio(*, audio_file_path, language):
        return {
            "language": "en-IN",
            "detected_languages": ["en-IN"],
            "full_text": "Transcription should remain completed.",
            "segments": [
                {
                    "start": 0.0,
                    "end": 2.0,
                    "text": "Transcription should remain completed.",
                }
            ],
        }

    def fail_embeddings(*_args, **_kwargs):
        raise RuntimeError("Simulated knowledge indexing failure")

    monkeypatch.setattr(
        transcription_worker,
        "convert_to_wav",
        mock_convert_to_wav,
    )
    monkeypatch.setattr(
        transcription_worker,
        "transcribe_audio",
        mock_transcribe_audio,
    )

    from app.services import embedding_service, knowledge_service

    monkeypatch.setattr(
        embedding_service,
        "generate_embeddings_batch",
        fail_embeddings,
    )
    monkeypatch.setattr(
        knowledge_service,
        "generate_embeddings_batch",
        fail_embeddings,
    )

    claimed_id = claim_next_job()
    assert claimed_id == job.id

    process_transcription(claimed_id)

    db_session.expire_all()

    completed_job = (
        db_session.query(Transcription)
        .filter(Transcription.id == job.id)
        .one()
    )

    assert completed_job.status == "completed"
    assert completed_job.indexing_status == "pending"
    assert completed_job.full_text == (
        "Transcription should remain completed."
    )
    assert completed_job.error_message is None

    assert process_pending_item_indexing() is True
    db_session.expire_all()
    db_session.refresh(completed_job)
    assert completed_job.status == "completed"
    assert completed_job.indexing_status == "failed"

    segments = (
        db_session.query(TranscriptSegment)
        .filter(TranscriptSegment.transcription_id == job.id)
        .all()
    )

    assert len(segments) == 1

def test_w4_process_transcription_missing_source_audio_marks_failed(
    db_session,
    authenticated_user,
    temp_audio_storage,
    monkeypatch,
):
    user, _ = authenticated_user
    _, job, _ = _create_recording_and_job(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Missing Source Audio",
        status="pending",
        write_audio_file=False,
    )

    monkeypatch.setattr(
        "app.worker.transcription_worker.convert_to_wav",
        lambda **kwargs: (_ for _ in ()).throw(AssertionError("convert_to_wav must not be called")),
    )
    monkeypatch.setattr(
        "app.worker.transcription_worker.transcribe_audio",
        lambda **kwargs: (_ for _ in ()).throw(AssertionError("transcribe_audio must not be called")),
    )

    claimed_id = claim_next_job()
    assert claimed_id == job.id
    process_transcription(claimed_id)

    db_session.expire_all()
    updated = db_session.query(Transcription).filter(Transcription.id == job.id).one()
    assert updated.status == "failed"
    assert updated.error_message == "Original audio file not found."
    assert updated.processing_started_at is None
    assert updated.completed_at is None
    assert db_session.query(TranscriptSegment).filter(TranscriptSegment.transcription_id == job.id).count() == 0
    assert _processing_temp_files(temp_audio_storage) == []


def test_w5_process_transcription_ffmpeg_failure_marks_failed_and_cleans_temp(
    db_session,
    authenticated_user,
    temp_audio_storage,
    monkeypatch,
):
    user, _ = authenticated_user
    _, job, source_path = _create_recording_and_job(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="FFmpeg Error Audio",
        status="pending",
    )

    captured_temp = {}

    def _failing_convert(*, source_path, output_path):
        Path(output_path).parent.mkdir(parents=True, exist_ok=True)
        Path(output_path).write_bytes(b"partial-temp-wav")
        captured_temp["path"] = Path(output_path)
        raise ValueError("Unable to convert this audio file.")

    monkeypatch.setattr("app.worker.transcription_worker.convert_to_wav", _failing_convert)
    monkeypatch.setattr(
        "app.worker.transcription_worker.transcribe_audio",
        lambda **kwargs: (_ for _ in ()).throw(AssertionError("transcribe_audio must not be called")),
    )

    claimed_id = claim_next_job()
    assert claimed_id == job.id
    process_transcription(claimed_id)

    db_session.expire_all()
    updated = db_session.query(Transcription).filter(Transcription.id == job.id).one()
    assert updated.status == "failed"
    assert updated.error_message == "Unable to convert this audio file."
    assert updated.processing_started_at is None
    assert updated.completed_at is None
    assert not captured_temp["path"].exists()
    assert _processing_temp_files(temp_audio_storage) == []
    assert source_path.is_file()


def test_w6_process_transcription_azure_failure_marks_failed_and_cleans_temp(
    db_session,
    authenticated_user,
    temp_audio_storage,
    monkeypatch,
):
    user, _ = authenticated_user
    _, job, _ = _create_recording_and_job(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Azure Failure Audio",
        status="pending",
    )

    captured_temp = {}

    def _mock_convert(*, source_path, output_path):
        Path(output_path).parent.mkdir(parents=True, exist_ok=True)
        Path(output_path).write_bytes(b"RIFFtemp-wav-for-azure")
        captured_temp["path"] = Path(output_path)
        return Path(output_path)

    def _failing_azure(*, audio_file_path, language):
        raise RuntimeError("Azure Speech recognition failed: simulated outage")

    monkeypatch.setattr("app.worker.transcription_worker.convert_to_wav", _mock_convert)
    monkeypatch.setattr("app.worker.transcription_worker.transcribe_audio", _failing_azure)

    claimed_id = claim_next_job()
    assert claimed_id == job.id
    process_transcription(claimed_id)

    db_session.expire_all()
    updated = db_session.query(Transcription).filter(Transcription.id == job.id).one()
    assert updated.status == "failed"
    assert updated.error_message == "Speech recognition service failed. Please retry."
    assert updated.processing_started_at is None
    assert updated.completed_at is None
    assert not captured_temp["path"].exists()
    assert _processing_temp_files(temp_audio_storage) == []
    assert db_session.query(TranscriptSegment).filter(TranscriptSegment.transcription_id == job.id).count() == 0


def test_w7_recover_interrupted_jobs_requeues_stale_and_preserves_others(
    db_session,
    authenticated_user,
    temp_audio_storage,
):
    user, _ = authenticated_user
    t0 = datetime(2026, 3, 4, 9, 0, 0, tzinfo=timezone.utc)
    now = t0 + timedelta(seconds=1000)

    _, proc_1, _ = _create_recording_and_job(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Interrupted Job 1",
        status="processing",
        created_at=t0,
        processing_started_at=t0,
    )
    _, proc_2, _ = _create_recording_and_job(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Interrupted Job 2",
        status="processing",
        created_at=t0 + timedelta(minutes=1),
        processing_started_at=t0 + timedelta(minutes=1),
    )
    _, existing_pending, _ = _create_recording_and_job(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Existing Pending",
        status="pending",
        created_at=t0 + timedelta(minutes=2),
    )
    _, completed_job, _ = _create_recording_and_job(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Completed Job",
        status="completed",
        created_at=t0 + timedelta(minutes=3),
        full_text="Completed transcript",
    )
    _, failed_job, _ = _create_recording_and_job(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Failed Job",
        status="failed",
        created_at=t0 + timedelta(minutes=4),
        error_message="Original failure",
    )

    recovered_count = recover_interrupted_jobs(stale_after_seconds=900, now=now)
    assert recovered_count == 2

    db_session.expire_all()
    expected_msg = (
        "Previous worker stopped before completing this job. "
        "Job has been queued again."
    )
    for job_id in (proc_1.id, proc_2.id):
        recovered = db_session.query(Transcription).filter(Transcription.id == job_id).one()
        assert recovered.status == "pending"
        assert recovered.processing_started_at is None
        assert recovered.retry_count == 1
        assert recovered.error_message == expected_msg

    pending_row = db_session.query(Transcription).filter(Transcription.id == existing_pending.id).one()
    assert pending_row.status == "pending"
    assert pending_row.retry_count == 0
    assert pending_row.error_message is None

    assert db_session.query(Transcription).filter(Transcription.id == completed_job.id).one().status == "completed"
    failed_row = db_session.query(Transcription).filter(Transcription.id == failed_job.id).one()
    assert failed_row.status == "failed"
    assert failed_row.error_message == "Original failure"

    # Recovered jobs can now be claimed again in FIFO order
    assert claim_next_job() == proc_1.id
    assert claim_next_job() == proc_2.id
    assert claim_next_job() == existing_pending.id


def test_w8_process_transcription_when_recording_deleted_before_processing(
    client,
    db_session,
    authenticated_user,
    temp_audio_storage,
    monkeypatch,
):
    user, headers = authenticated_user
    recording, job, audio_path = _create_recording_and_job(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Deleted Before Processing",
        status="pending",
    )
    job_id = job.id

    claimed_id = claim_next_job()
    assert claimed_id == job_id

    # Owner deletes the recording via API (CASCADE removes Transcription row) before processing starts
    del_resp = client.delete(f"/recordings/{recording.id}", headers=headers)
    assert del_resp.status_code == 200
    assert not audio_path.exists()

    monkeypatch.setattr(
        "app.worker.transcription_worker.convert_to_wav",
        lambda **kwargs: (_ for _ in ()).throw(AssertionError("convert_to_wav must not be called")),
    )
    monkeypatch.setattr(
        "app.worker.transcription_worker.transcribe_audio",
        lambda **kwargs: (_ for _ in ()).throw(AssertionError("transcribe_audio must not be called")),
    )

    # Worker logs missing job and exits cleanly without creating orphan records or temp files
    process_transcription(claimed_id)

    db_session.expire_all()
    assert db_session.query(Transcription).filter(Transcription.id == job_id).first() is None
    assert _processing_temp_files(temp_audio_storage) == []


def test_w9_claim_next_job_uses_id_asc_tiebreaker_for_equal_created_at(
    db_session,
    authenticated_user,
    temp_audio_storage,
):
    user, _ = authenticated_user
    same_ts = datetime(2026, 3, 5, 12, 0, 0, tzinfo=timezone.utc)

    _, job_a, _ = _create_recording_and_job(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Tie A",
        status="pending",
        created_at=same_ts,
    )
    _, job_b, _ = _create_recording_and_job(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Tie B",
        status="pending",
        created_at=same_ts,
    )
    _, job_c, _ = _create_recording_and_job(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Tie C",
        status="pending",
        created_at=same_ts,
    )
    assert job_a.id < job_b.id < job_c.id

    assert claim_next_job() == job_a.id
    assert claim_next_job() == job_b.id
    assert claim_next_job() == job_c.id
    assert claim_next_job() is None


def test_w10_recover_lease_boundaries_fresh_null_and_exact_cutoff(
    db_session,
    authenticated_user,
    temp_audio_storage,
):
    user, _ = authenticated_user
    now = datetime(2026, 3, 6, 12, 0, 0, tzinfo=timezone.utc)
    stale_after = 900
    cutoff = now - timedelta(seconds=stale_after)

    _, fresh_job, _ = _create_recording_and_job(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Fresh Job",
        status="processing",
        processing_started_at=now - timedelta(seconds=60),
    )
    _, just_inside_lease, _ = _create_recording_and_job(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Inside Lease Boundary",
        status="processing",
        processing_started_at=cutoff + timedelta(seconds=1),
    )
    _, exact_cutoff_job, _ = _create_recording_and_job(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Exact Cutoff Stale",
        status="processing",
        processing_started_at=cutoff,
    )
    _, null_timestamp_job, _ = _create_recording_and_job(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Null Lease Stale",
        status="processing",
        processing_started_at=None,
    )

    recovered_count = recover_interrupted_jobs(stale_after_seconds=stale_after, now=now)
    assert recovered_count == 2

    db_session.expire_all()
    for active_id in (fresh_job.id, just_inside_lease.id):
        row = db_session.query(Transcription).filter(Transcription.id == active_id).one()
        assert row.status == "processing"
        assert row.processing_started_at is not None
        assert row.retry_count == 0

    for stale_id in (exact_cutoff_job.id, null_timestamp_job.id):
        row = db_session.query(Transcription).filter(Transcription.id == stale_id).one()
        assert row.status == "pending"
        assert row.processing_started_at is None
        assert row.retry_count == 1


def test_w11_recover_preserves_completed_segments_and_fails_at_max_retries(
    db_session,
    authenticated_user,
    temp_audio_storage,
):
    user, _ = authenticated_user
    now = datetime(2026, 3, 7, 12, 0, 0, tzinfo=timezone.utc)
    stale_ts = now - timedelta(seconds=1200)

    _, requeue_with_segments, _ = _create_recording_and_job(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Requeue Clearing Segments",
        status="processing",
        processing_started_at=stale_ts,
        retry_count=MAX_RETRIES - 1,
        segments=[(0.0, 2.0, "Leftover segment")],
    )
    _, exhausted_job, _ = _create_recording_and_job(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Exhausted Retries Job",
        status="processing",
        processing_started_at=stale_ts,
        retry_count=MAX_RETRIES,
    )

    # This segment represents a chunk that was checkpointed before the worker stopped.
    requeue_with_segments.total_chunks = 2
    requeue_with_segments.completed_chunks = 1
    requeue_with_segments.last_completed_chunk = 0
    db_session.commit()

    recovered_count = recover_interrupted_jobs(stale_after_seconds=900, now=now)
    assert recovered_count == 2

    db_session.expire_all()
    requeued = (
        db_session.query(Transcription)
        .filter(Transcription.id == requeue_with_segments.id)
        .one()
    )
    assert requeued.status == "pending"
    assert requeued.retry_count == MAX_RETRIES
    assert requeued.processing_started_at is None
    preserved_segments = (
        db_session.query(TranscriptSegment)
        .filter(TranscriptSegment.transcription_id == requeue_with_segments.id)
        .all()
    )
    assert [(segment.start_sec, segment.end_sec, segment.text) for segment in preserved_segments] == [
        (0.0, 2.0, "Leftover segment")
    ]

    exhausted = db_session.query(Transcription).filter(Transcription.id == exhausted_job.id).one()
    assert exhausted.status == "failed"
    assert exhausted.retry_count == MAX_RETRIES
    assert exhausted.processing_started_at is None
    assert (
        exhausted.error_message
        == "Transcription stopped responding and exceeded the maximum retry limit."
    )


def test_w12_recover_interrupted_jobs_skip_locked_with_two_sessions(
    db_session,
    worker_session_factory,
    authenticated_user,
    temp_audio_storage,
):
    user, _ = authenticated_user
    now = datetime(2026, 3, 8, 12, 0, 0, tzinfo=timezone.utc)
    stale_ts = now - timedelta(seconds=1200)

    _, locked_stale, _ = _create_recording_and_job(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Locked Stale Job",
        status="processing",
        processing_started_at=stale_ts,
    )
    _, unlocked_stale, _ = _create_recording_and_job(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Unlocked Stale Job",
        status="processing",
        created_at=datetime(2026, 3, 8, 11, 59, 0, tzinfo=timezone.utc),
        processing_started_at=stale_ts,
    )

    lock_session = worker_session_factory()
    try:
        locked_row = (
            lock_session.query(Transcription)
            .filter(Transcription.id == locked_stale.id)
            .with_for_update()
            .one()
        )
        assert locked_row.status == "processing"

        # Independent recovery worker skips locked_stale and recovers unlocked_stale immediately
        recovered_while_locked = recover_interrupted_jobs(stale_after_seconds=900, now=now)
        assert recovered_while_locked == 1
    finally:
        lock_session.rollback()
        lock_session.close()

    db_session.expire_all()
    assert db_session.query(Transcription).filter(Transcription.id == unlocked_stale.id).one().status == "pending"
    assert db_session.query(Transcription).filter(Transcription.id == locked_stale.id).one().status == "processing"

    # Once lock releases, subsequent recovery picks up locked_stale
    assert recover_interrupted_jobs(stale_after_seconds=900, now=now) == 1
    db_session.expire_all()
    assert db_session.query(Transcription).filter(Transcription.id == locked_stale.id).one().status == "pending"


def test_w13_second_worker_startup_cannot_steal_fresh_active_job(
    db_session,
    authenticated_user,
    temp_audio_storage,
):
    user, _ = authenticated_user
    _, active_job, _ = _create_recording_and_job(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Active Worker 1 Job",
        status="pending",
    )

    # Worker 1 claims the job (sets processing_started_at = utcnow)
    claimed_by_w1 = claim_next_job()
    assert claimed_by_w1 == active_job.id

    # Worker 2 starts up and runs recovery + claim_next_job()
    assert recover_interrupted_jobs() == 0
    assert claim_next_job() is None

    db_session.expire_all()
    persisted = db_session.query(Transcription).filter(Transcription.id == active_job.id).one()
    assert persisted.status == "processing"
    assert persisted.retry_count == 0
    assert persisted.processing_started_at is not None


def test_w14_run_worker_runs_startup_and_periodic_recovery(
    monkeypatch,
):
    recovery_calls = []
    sleep_calls = []
    monotonic_values = iter([0.0, 10.0, 65.0])

    monkeypatch.setattr(settings, "WORKER_POLL_INTERVAL_SECONDS", 7)
    monkeypatch.setattr(settings, "WORKER_RECOVERY_INTERVAL_SECONDS", 60)
    monkeypatch.setattr(
        transcription_worker,
        "recover_interrupted_jobs",
        lambda: recovery_calls.append("recovered") or 0,
    )
    monkeypatch.setattr(transcription_worker, "claim_next_job", lambda: None)
    monkeypatch.setattr(transcription_worker.time, "monotonic", lambda: next(monotonic_values))
    monkeypatch.setattr(
        transcription_worker.time,
        "sleep",
        lambda seconds: sleep_calls.append(seconds),
    )

    run_worker(max_iterations=2)

    # 1 startup recovery + 1 periodic recovery at t=65.0 (>= 60s)
    assert len(recovery_calls) == 2
    assert sleep_calls == [7, 7]


def test_w15_process_transcription_closes_db_session_before_ffmpeg_and_azure(
    db_session,
    worker_session_factory,
    authenticated_user,
    temp_audio_storage,
    monkeypatch,
):
    user, _ = authenticated_user
    _, job, _ = _create_recording_and_job(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Short Session Lifecycle",
        status="pending",
    )

    events = []
    active_sessions = 0
    real_factory = worker_session_factory

    class _TrackedSession:
        def __init__(self, inner) -> None:
            nonlocal active_sessions
            self._inner = inner
            active_sessions += 1
            events.append("open")

        def close(self) -> None:
            nonlocal active_sessions
            if active_sessions > 0:
                active_sessions -= 1
            events.append("close")
            self._inner.close()

        def __getattr__(self, name):
            return getattr(self._inner, name)

    monkeypatch.setattr(
        transcription_worker,
        "SessionLocal",
        lambda: _TrackedSession(real_factory()),
    )

    claimed_id = claim_next_job()
    assert claimed_id == job.id
    events.clear()

    def _mock_convert(*, source_path, output_path):
        # FFmpeg must run without a database session held open.
        assert active_sessions == 0
        events.append("ffmpeg")
        Path(output_path).parent.mkdir(parents=True, exist_ok=True)
        Path(output_path).write_bytes(b"RIFFshort-session-wav")
        return Path(output_path)

    def _mock_transcribe(*, audio_file_path, language):
        # Azure calls can take a long time, so no DB session may be held.
        assert active_sessions == 0
        events.append("azure")
        return {
            "language": "en-IN",
            "detected_languages": ["en-IN"],
            "full_text": "Session closed cleanly.",
            "segments": [{"start": 0.0, "end": 1.0, "text": "Session closed cleanly."}],
        }

    monkeypatch.setattr("app.worker.transcription_worker.convert_to_wav", _mock_convert)
    monkeypatch.setattr("app.worker.transcription_worker.transcribe_audio", _mock_transcribe)

    process_transcription(claimed_id)

    assert "ffmpeg" in events
    assert "azure" in events
    assert active_sessions == 0
    assert events.count("open") == events.count("close")


def test_w16_process_transcription_aborts_completion_if_deleted_mid_processing(
    client,
    db_session,
    authenticated_user,
    temp_audio_storage,
    monkeypatch,
):
    user, headers = authenticated_user
    recording, job, _ = _create_recording_and_job(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Deleted Mid Processing",
        status="pending",
    )
    job_id = job.id
    claimed_id = claim_next_job()
    assert claimed_id == job_id

    def _mock_convert(*, source_path, output_path):
        Path(output_path).parent.mkdir(parents=True, exist_ok=True)
        Path(output_path).write_bytes(b"RIFFdeleted-mid-run")
        return Path(output_path)

    def _mock_transcribe_deleting_recording(*, audio_file_path, language):
        del_resp = client.delete(f"/recordings/{recording.id}", headers=headers)
        assert del_resp.status_code == 200
        return {
            "language": "en-IN",
            "detected_languages": ["en-IN"],
            "full_text": "Should not recreate.",
            "segments": [{"start": 0.0, "end": 1.0, "text": "Should not recreate."}],
        }

    monkeypatch.setattr("app.worker.transcription_worker.convert_to_wav", _mock_convert)
    monkeypatch.setattr(
        "app.worker.transcription_worker.transcribe_audio",
        _mock_transcribe_deleting_recording,
    )

    process_transcription(claimed_id)

    db_session.expire_all()
    assert db_session.query(Transcription).filter(Transcription.id == job_id).first() is None
    assert (
        db_session.query(TranscriptSegment)
        .filter(TranscriptSegment.transcription_id == job_id)
        .count()
        == 0
    )
    assert _processing_temp_files(temp_audio_storage) == []


def test_w17_process_transcription_aborts_completion_if_lease_reclaimed(
    db_session,
    worker_session_factory,
    authenticated_user,
    temp_audio_storage,
    monkeypatch,
):
    user, _ = authenticated_user
    _, job, _ = _create_recording_and_job(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Stolen Lease Completion",
        status="pending",
    )
    claimed_id = claim_next_job()
    assert claimed_id == job.id

    new_lease_ts = datetime(2026, 4, 1, 12, 0, 0, tzinfo=timezone.utc)

    def _mock_convert(*, source_path, output_path):
        Path(output_path).parent.mkdir(parents=True, exist_ok=True)
        Path(output_path).write_bytes(b"RIFFstolen-lease")
        return Path(output_path)

    def _mock_transcribe_with_stolen_lease(*, audio_file_path, language):
        reclaim_session = worker_session_factory()
        try:
            row = reclaim_session.query(Transcription).filter(Transcription.id == job.id).one()
            row.processing_started_at = new_lease_ts
            reclaim_session.commit()
        finally:
            reclaim_session.close()
        return {
            "language": "en-IN",
            "detected_languages": ["en-IN"],
            "full_text": "Stale worker output",
            "segments": [{"start": 0.0, "end": 1.0, "text": "Stale worker output"}],
        }

    monkeypatch.setattr("app.worker.transcription_worker.convert_to_wav", _mock_convert)
    monkeypatch.setattr(
        "app.worker.transcription_worker.transcribe_audio",
        _mock_transcribe_with_stolen_lease,
    )

    process_transcription(claimed_id)

    db_session.expire_all()
    persisted = db_session.query(Transcription).filter(Transcription.id == job.id).one()
    assert persisted.status == "processing"
    assert persisted.processing_started_at == new_lease_ts
    assert persisted.full_text is None
    assert (
        db_session.query(TranscriptSegment)
        .filter(TranscriptSegment.transcription_id == job.id)
        .count()
        == 0
    )
    assert _processing_temp_files(temp_audio_storage) == []


def test_w18_process_transcription_aborts_failure_write_if_lease_stolen(
    db_session,
    worker_session_factory,
    authenticated_user,
    temp_audio_storage,
    monkeypatch,
):
    user, _ = authenticated_user
    _, job, _ = _create_recording_and_job(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Stolen Lease Failure",
        status="pending",
    )
    claimed_id = claim_next_job()
    assert claimed_id == job.id

    new_lease_ts = datetime(2026, 4, 2, 12, 0, 0, tzinfo=timezone.utc)

    def _mock_convert(*, source_path, output_path):
        Path(output_path).parent.mkdir(parents=True, exist_ok=True)
        Path(output_path).write_bytes(b"RIFFstolen-lease-fail")
        return Path(output_path)

    def _mock_transcribe_stolen_then_fail(*, audio_file_path, language):
        reclaim_session = worker_session_factory()
        try:
            row = reclaim_session.query(Transcription).filter(Transcription.id == job.id).one()
            row.processing_started_at = new_lease_ts
            reclaim_session.commit()
        finally:
            reclaim_session.close()
        raise RuntimeError("Old worker Azure failure")

    monkeypatch.setattr("app.worker.transcription_worker.convert_to_wav", _mock_convert)
    monkeypatch.setattr(
        "app.worker.transcription_worker.transcribe_audio",
        _mock_transcribe_stolen_then_fail,
    )

    process_transcription(claimed_id)

    db_session.expire_all()
    persisted = db_session.query(Transcription).filter(Transcription.id == job.id).one()
    assert persisted.status == "processing"
    assert persisted.processing_started_at == new_lease_ts
    assert persisted.error_message is None
    assert _processing_temp_files(temp_audio_storage) == []


def test_w19_process_transcription_replaces_existing_segments_without_duplication(
    db_session,
    authenticated_user,
    temp_audio_storage,
    monkeypatch,
):
    user, _ = authenticated_user
    _, job, _ = _create_recording_and_job(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Replace Segments",
        status="pending",
        segments=[(0.0, 1.0, "Stale segment 1"), (1.0, 2.0, "Stale segment 2")],
    )
    claimed_id = claim_next_job()
    assert claimed_id == job.id

    def _mock_convert(*, source_path, output_path):
        Path(output_path).parent.mkdir(parents=True, exist_ok=True)
        Path(output_path).write_bytes(b"RIFFreplace-segments")
        return Path(output_path)

    def _mock_transcribe(*, audio_file_path, language):
        return {
            "language": "en-IN",
            "detected_languages": ["en-IN"],
            "full_text": "Fresh replacement segment.",
            "segments": [{"start": 0.0, "end": 2.5, "text": "Fresh replacement segment."}],
        }

    monkeypatch.setattr("app.worker.transcription_worker.convert_to_wav", _mock_convert)
    monkeypatch.setattr("app.worker.transcription_worker.transcribe_audio", _mock_transcribe)

    process_transcription(claimed_id)

    db_session.expire_all()
    segments = (
        db_session.query(TranscriptSegment)
        .filter(TranscriptSegment.transcription_id == job.id)
        .all()
    )
    assert [(s.start_sec, s.end_sec, s.text) for s in segments] == [
        (0.0, 2.5, "Fresh replacement segment."),
    ]


def test_w20_process_transcription_sanitizes_internal_os_errors_and_cleans_temp_wav(
    db_session,
    authenticated_user,
    temp_audio_storage,
    monkeypatch,
):
    user, _ = authenticated_user
    _, job, _ = _create_recording_and_job(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        title="Internal OSError Audio",
        status="pending",
    )
    claimed_id = claim_next_job()
    assert claimed_id == job.id

    captured_temp = {}

    def _mock_convert_os_error(*, source_path, output_path):
        Path(output_path).parent.mkdir(parents=True, exist_ok=True)
        Path(output_path).write_bytes(b"partial-temp-wav")
        captured_temp["path"] = Path(output_path)
        raise OSError("/sensitive/host/path/audio.wav: permission denied")

    monkeypatch.setattr("app.worker.transcription_worker.convert_to_wav", _mock_convert_os_error)

    process_transcription(claimed_id)

    db_session.expire_all()
    updated = db_session.query(Transcription).filter(Transcription.id == job.id).one()
    assert updated.status == "failed"
    assert updated.error_message == "Transcription failed due to an internal processing error."
    assert "/sensitive/host/path" not in updated.error_message
    assert not captured_temp["path"].exists()
    assert _processing_temp_files(temp_audio_storage) == []


def test_w21_process_transcription_rejects_audio_path_outside_storage(
    db_session,
    authenticated_user,
    temp_audio_storage,
    monkeypatch,
):
    user, _ = authenticated_user
    outside_file = (temp_audio_storage.parent / "outside_audio.wav").resolve()
    outside_file.write_bytes(b"RIFFoutside-audio")

    traversal_path = temp_audio_storage / ".." / "outside_audio.wav"
    recording = Recording(
        user_id=user["id"],
        title="Escaped Traversal Path",
        file_path=str(traversal_path),
        duration=5.0,
        source="uploaded",
    )
    db_session.add(recording)
    db_session.flush()
    job = Transcription(recording_id=recording.id, status="pending")
    db_session.add(job)
    db_session.commit()
    db_session.refresh(job)

    monkeypatch.setattr(
        "app.worker.transcription_worker.convert_to_wav",
        lambda **kwargs: (_ for _ in ()).throw(AssertionError("convert_to_wav must not be called")),
    )
    monkeypatch.setattr(
        "app.worker.transcription_worker.transcribe_audio",
        lambda **kwargs: (_ for _ in ()).throw(AssertionError("transcribe_audio must not be called")),
    )

    claimed_id = claim_next_job()
    assert claimed_id == job.id
    process_transcription(claimed_id)

    db_session.expire_all()
    updated = db_session.query(Transcription).filter(Transcription.id == job.id).one()
    assert updated.status == "failed"
    assert updated.error_message == "Transcription failed due to an internal processing error."
    assert _processing_temp_files(temp_audio_storage) == []


def test_w22_process_transcription_rejects_symlink_escape(
    db_session,
    authenticated_user,
    temp_audio_storage,
    monkeypatch,
):
    user, _ = authenticated_user
    user_dir = temp_audio_storage / str(user["id"])
    user_dir.mkdir(parents=True, exist_ok=True)

    outside_target = (temp_audio_storage.parent / "secret_outside.wav").resolve()
    outside_target.write_bytes(b"RIFFsecret-outside")

    symlink_path = user_dir / "escape_link.wav"
    try:
        symlink_path.symlink_to(outside_target)
    except (OSError, NotImplementedError) as exc:
        pytest.skip(f"Symlink creation unavailable on this platform: {exc}")

    recording = Recording(
        user_id=user["id"],
        title="Symlink Escape",
        file_path=str(symlink_path),
        duration=5.0,
        source="uploaded",
    )
    db_session.add(recording)
    db_session.flush()
    job = Transcription(recording_id=recording.id, status="pending")
    db_session.add(job)
    db_session.commit()
    db_session.refresh(job)

    monkeypatch.setattr(
        "app.worker.transcription_worker.convert_to_wav",
        lambda **kwargs: (_ for _ in ()).throw(AssertionError("convert_to_wav must not be called")),
    )
    monkeypatch.setattr(
        "app.worker.transcription_worker.transcribe_audio",
        lambda **kwargs: (_ for _ in ()).throw(AssertionError("transcribe_audio must not be called")),
    )

    claimed_id = claim_next_job()
    assert claimed_id == job.id
    process_transcription(claimed_id)

    db_session.expire_all()
    updated = db_session.query(Transcription).filter(Transcription.id == job.id).one()
    assert updated.status == "failed"
    assert updated.error_message == "Transcription failed due to an internal processing error."
    assert _processing_temp_files(temp_audio_storage) == []


def test_w25_process_transcription_code_mixed_across_chunks_preserves_language(
    db_session,
    authenticated_user,
    temp_audio_storage,
    monkeypatch,
):
    user, _ = authenticated_user
    _, job, _ = _create_recording_and_job(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        requested_language="hi-en",
    )

    def _mock_convert(*, source_path, output_path):
        Path(output_path).write_bytes(b"RIFFmock-wav")
        return Path(output_path)

    def _mock_two_chunks(audio_file_path, output_dir, chunk_duration=None):
        chunk_dir = Path(output_dir)
        chunk_dir.mkdir(parents=True, exist_ok=True)
        c0 = chunk_dir / "chunk_0000.wav"
        c1 = chunk_dir / "chunk_0001.wav"
        c0.write_bytes(b"RIFFchunk0")
        c1.write_bytes(b"RIFFchunk1")
        return [
            {"chunk_index": 0, "start_sec": 0.0, "end_sec": 120.0, "file_path": str(c0)},
            {"chunk_index": 1, "start_sec": 120.0, "end_sec": 240.0, "file_path": str(c1)},
        ]

    chunk_calls: list[str | None] = []

    def _mock_transcribe(*, audio_file_path, language):
        chunk_calls.append(language)
        if Path(audio_file_path).name == "chunk_0000.wav":
            return {
                "language": "en-IN",
                "detected_languages": ["en-IN"],
                "full_text": "Good morning team.",
                "segments": [{"start": 1.0, "end": 3.0, "text": "Good morning team."}],
            }
        return {
            "language": "hi-IN",
            "detected_languages": ["hi-IN"],
            "full_text": "Aaj roadmap final karte hain.",
            "segments": [{"start": 2.0, "end": 5.5, "text": "Aaj roadmap final karte hain."}],
        }

    monkeypatch.setattr("app.worker.transcription_worker.convert_to_wav", _mock_convert)
    monkeypatch.setattr("app.worker.transcription_worker.split_audio_into_chunks", _mock_two_chunks)
    monkeypatch.setattr("app.worker.transcription_worker.transcribe_audio", _mock_transcribe)

    claimed_id = claim_next_job()
    assert claimed_id == job.id
    process_transcription(claimed_id)

    assert chunk_calls == ["hi-en", "hi-en"]
    db_session.expire_all()
    updated = db_session.query(Transcription).filter(Transcription.id == job.id).one()
    assert updated.status == "completed"
    assert updated.language == "hi-en"
    assert updated.total_chunks == 2
    assert updated.completed_chunks == 2
    assert [(s.start_sec, s.end_sec, s.text) for s in updated.segments] == [
        (1.0, 3.0, "Good morning team."),
        (122.0, 125.5, "Aaj roadmap final karte hain."),
    ]


def test_w26_diarization_disabled_uses_standard_path_and_stores_null_speaker_labels(
    db_session,
    authenticated_user,
    temp_audio_storage,
    monkeypatch,
):
    user, _ = authenticated_user
    _, job, _ = _create_recording_and_job(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        requested_language="en-IN",
        enable_diarization=False,
    )

    monkeypatch.setattr(
        "app.worker.transcription_worker.convert_to_wav",
        lambda *, source_path, output_path: (
            Path(output_path).write_bytes(b"RIFFwav") or Path(output_path)
        ),
    )

    standard_calls = []

    def _mock_standard(*, audio_file_path, language):
        standard_calls.append(language)
        return {
            "language": "en-IN",
            "detected_languages": ["en-IN"],
            "full_text": "Standard path only.",
            "segments": [{"start": 0.0, "end": 2.0, "text": "Standard path only."}],
        }

    monkeypatch.setattr("app.worker.transcription_worker.transcribe_audio", _mock_standard)
    monkeypatch.setattr(
        "app.worker.transcription_worker.transcribe_audio_with_diarization",
        lambda **kwargs: (_ for _ in ()).throw(
            AssertionError("ConversationTranscriber must not run when disabled")
        ),
    )

    claimed_id = claim_next_job()
    assert claimed_id == job.id
    process_transcription(claimed_id)

    assert standard_calls == ["en-IN"]
    db_session.expire_all()
    updated = db_session.query(Transcription).filter(Transcription.id == job.id).one()
    assert updated.status == "completed"
    assert updated.enable_diarization is False
    assert [(s.text, s.speaker_label) for s in updated.segments] == [
        ("Standard path only.", None),
    ]


def test_w27_diarization_enabled_single_chunk_stores_azure_labels_and_null_for_unknown(
    db_session,
    authenticated_user,
    temp_audio_storage,
    monkeypatch,
    caplog,
):
    user, _ = authenticated_user
    _, job, _ = _create_recording_and_job(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        requested_language="en-IN",
        enable_diarization=True,
    )

    monkeypatch.setattr(
        "app.worker.transcription_worker.convert_to_wav",
        lambda *, source_path, output_path: (
            Path(output_path).write_bytes(b"RIFFwav") or Path(output_path)
        ),
    )
    monkeypatch.setattr(
        "app.worker.transcription_worker.transcribe_audio",
        lambda **kwargs: (_ for _ in ()).throw(
            AssertionError("Standard transcribe_audio must not run when diarization is enabled")
        ),
    )

    diarized_calls = []

    def _mock_diarized(*, audio_file_path, language):
        diarized_calls.append(language)
        return {
            "language": "en-IN",
            "detected_languages": ["en-IN"],
            "speakers": ["Guest-1", "Guest-2"],
            "full_text": "Intro unclear. Agenda check. Sounds right.",
            "segments": [
                {"start": 0.0, "end": 1.5, "text": "Intro unclear.", "speaker_id": "Unknown"},
                {"start": 1.6, "end": 3.5, "text": "Agenda check.", "speaker_id": "Guest-1"},
                {"start": 4.0, "end": 5.5, "text": "Sounds right.", "speaker_id": "Guest-2"},
                {"start": 6.0, "end": 7.0, "text": "Trailing note.", "speaker_id": ""},
            ],
        }

    monkeypatch.setattr(
        "app.worker.transcription_worker.transcribe_audio_with_diarization",
        _mock_diarized,
    )

    claimed_id = claim_next_job()
    assert claimed_id == job.id
    with caplog.at_level("INFO"):
        process_transcription(claimed_id)

    assert "diarized 4 segments across 2 distinct speakers ['Guest-1', 'Guest-2']" in caplog.text
    assert "Agenda check." not in caplog.text
    assert "Sounds right." not in caplog.text

    assert diarized_calls == ["en-IN"]
    db_session.expire_all()
    updated = db_session.query(Transcription).filter(Transcription.id == job.id).one()
    assert updated.status == "completed"
    assert updated.enable_diarization is True
    assert [(s.start_sec, s.end_sec, s.text, s.speaker_label) for s in updated.segments] == [
        (0.0, 1.5, "Intro unclear.", None),
        (1.6, 3.5, "Agenda check.", "Guest-1"),
        (4.0, 5.5, "Sounds right.", "Guest-2"),
        (6.0, 7.0, "Trailing note.", None),
    ]


def test_w28_diarization_multi_chunk_namespaces_labels_and_preserves_across_checkpoint_recovery(
    db_session,
    authenticated_user,
    temp_audio_storage,
    monkeypatch,
):
    user, _ = authenticated_user
    _, job, _ = _create_recording_and_job(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        requested_language="en-IN",
        enable_diarization=True,
    )

    monkeypatch.setattr(
        "app.worker.transcription_worker.convert_to_wav",
        lambda *, source_path, output_path: (
            Path(output_path).write_bytes(b"RIFFwav") or Path(output_path)
        ),
    )

    def _mock_two_chunks(audio_file_path, output_dir, chunk_duration=None):
        chunk_dir = Path(output_dir)
        chunk_dir.mkdir(parents=True, exist_ok=True)
        c0 = chunk_dir / "chunk_0000.wav"
        c1 = chunk_dir / "chunk_0001.wav"
        c0.write_bytes(b"RIFFc0")
        c1.write_bytes(b"RIFFc1")
        return [
            {"chunk_index": 0, "start_sec": 0.0, "end_sec": 120.0, "file_path": str(c0)},
            {"chunk_index": 1, "start_sec": 120.0, "end_sec": 240.0, "file_path": str(c1)},
        ]

    monkeypatch.setattr(
        "app.worker.transcription_worker.split_audio_into_chunks",
        _mock_two_chunks,
    )

    attempt = {"chunk1_should_fail": True}
    calls: list[str] = []

    def _mock_diarized_chunks(*, audio_file_path, language):
        name = Path(audio_file_path).name
        calls.append(name)
        if name == "chunk_0000.wav":
            return {
                "language": "en-IN",
                "detected_languages": ["en-IN"],
                "speakers": ["Guest-1", "Guest-2"],
                "full_text": "Part one. Unclear note. Part two.",
                "segments": [
                    {"start": 1.0, "end": 3.0, "text": "Part one.", "speaker_id": "Guest-1"},
                    {"start": 3.5, "end": 4.5, "text": "Unclear note.", "speaker_id": "Unknown"},
                    {"start": 5.0, "end": 7.0, "text": "Part two.", "speaker_id": "Guest-2"},
                ],
            }
        if attempt["chunk1_should_fail"]:
            raise RuntimeError("Transient Azure chunk 2 failure")
        return {
            "language": "en-IN",
            "detected_languages": ["en-IN"],
            "speakers": ["Guest-1"],
            "full_text": "Chunk two speaker. Unidentified end.",
            "segments": [
                {"start": 2.0, "end": 4.0, "text": "Chunk two speaker.", "speaker_id": "Guest-1"},
                {"start": 5.0, "end": 6.0, "text": "Unidentified end.", "speaker_id": None},
            ],
        }

    monkeypatch.setattr(
        "app.worker.transcription_worker.transcribe_audio_with_diarization",
        _mock_diarized_chunks,
    )

    # Pass 1: Chunk 1 succeeds & checkpoints, Chunk 2 fails.
    claimed_1 = claim_next_job()
    assert claimed_1 == job.id
    process_transcription(claimed_1)

    db_session.expire_all()
    after_fail = db_session.query(Transcription).filter(Transcription.id == job.id).one()
    assert after_fail.status == "failed"
    assert after_fail.completed_chunks == 1
    assert after_fail.total_chunks == 2
    assert [(s.text, s.speaker_label) for s in after_fail.segments] == [
        ("Part one.", "Chunk-1:Guest-1"),
        ("Unclear note.", None),
        ("Part two.", "Chunk-1:Guest-2"),
    ]

    # Simulate stale/pending recovery or requeue preserving chunk-1 checkpoint.
    after_fail.status = "pending"
    db_session.commit()
    attempt["chunk1_should_fail"] = False
    calls.clear()

    claimed_2 = claim_next_job()
    assert claimed_2 == job.id
    process_transcription(claimed_2)

    # Chunk 0 is skipped cleanly; only Chunk 1 runs and namespaces Chunk-2:Guest-1.
    assert calls == ["chunk_0001.wav"]
    db_session.expire_all()
    completed = db_session.query(Transcription).filter(Transcription.id == job.id).one()
    assert completed.status == "completed"
    assert completed.completed_chunks == 2
    assert [(s.start_sec, s.end_sec, s.text, s.speaker_label) for s in completed.segments] == [
        (1.0, 3.0, "Part one.", "Chunk-1:Guest-1"),
        (3.5, 4.5, "Unclear note.", None),
        (5.0, 7.0, "Part two.", "Chunk-1:Guest-2"),
        (122.0, 124.0, "Chunk two speaker.", "Chunk-2:Guest-1"),
        (125.0, 126.0, "Unidentified end.", None),
    ]


def test_w29_format_chunk_speaker_label_prevents_collisions_and_keeps_normal_labels():
    from typing import get_type_hints

    assert transcription_worker._format_chunk_speaker_label(
        "Guest-1",
        chunk_index=0,
        total_chunks=1,
    ) == "Guest-1"
    assert transcription_worker._format_chunk_speaker_label(
        "Guest-1",
        chunk_index=0,
        total_chunks=2,
    ) == "Chunk-1:Guest-1"
    assert transcription_worker._format_chunk_speaker_label(
        "Guest-1",
        chunk_index=1,
        total_chunks=2,
    ) == "Chunk-2:Guest-1"
    assert transcription_worker._format_chunk_speaker_label(
        "Unknown",
        chunk_index=1,
        total_chunks=2,
    ) is None

    prefix = "speaker_very_long_organization_identifier_" + ("x" * 30)
    id_a = f"{prefix}_A"
    id_b = f"{prefix}_B"

    single_a = transcription_worker._format_chunk_speaker_label(id_a, chunk_index=0, total_chunks=1)
    single_b = transcription_worker._format_chunk_speaker_label(id_b, chunk_index=0, total_chunks=1)
    assert single_a is not None and single_b is not None
    assert len(single_a) == 64 and len(single_b) == 64
    assert single_a != single_b
    assert single_a == transcription_worker._format_chunk_speaker_label(id_a, chunk_index=0, total_chunks=1)

    multi_a = transcription_worker._format_chunk_speaker_label(id_a, chunk_index=1, total_chunks=3)
    multi_b = transcription_worker._format_chunk_speaker_label(id_b, chunk_index=1, total_chunks=3)
    assert multi_a is not None and multi_b is not None
    assert multi_a.startswith("Chunk-2:") and multi_b.startswith("Chunk-2:")
    assert len(multi_a) == 64 and len(multi_b) == 64
    assert multi_a != multi_b

    hints = get_type_hints(transcription_worker._load_claimed_job)
    assert hints["return"] == (tuple[str, str | None, datetime, int, int, bool] | None)


def test_w30_manual_retry_after_partial_multi_chunk_failure_restarts_from_chunk_one(
    client,
    db_session,
    authenticated_user,
    temp_audio_storage,
    monkeypatch,
):
    user, headers = authenticated_user
    recording, job, _ = _create_recording_and_job(
        db_session,
        user_id=user["id"],
        temp_audio_storage=temp_audio_storage,
        requested_language="hi-en",
        enable_diarization=True,
    )

    monkeypatch.setattr(
        "app.worker.transcription_worker.convert_to_wav",
        lambda *, source_path, output_path: (
            Path(output_path).write_bytes(b"RIFFwav") or Path(output_path)
        ),
    )

    def _mock_two_chunks(audio_file_path, output_dir, chunk_duration=None):
        chunk_dir = Path(output_dir)
        chunk_dir.mkdir(parents=True, exist_ok=True)
        c0 = chunk_dir / "chunk_0000.wav"
        c1 = chunk_dir / "chunk_0001.wav"
        c0.write_bytes(b"RIFFc0")
        c1.write_bytes(b"RIFFc1")
        return [
            {"chunk_index": 0, "start_sec": 0.0, "end_sec": 120.0, "file_path": str(c0)},
            {"chunk_index": 1, "start_sec": 120.0, "end_sec": 240.0, "file_path": str(c1)},
        ]

    monkeypatch.setattr(
        "app.worker.transcription_worker.split_audio_into_chunks",
        _mock_two_chunks,
    )

    state = {"fail_chunk_2": True, "calls": []}

    def _mock_diarized(*, audio_file_path, language):
        name = Path(audio_file_path).name
        state["calls"].append(name)
        if name == "chunk_0000.wav":
            return {
                "language": "en-IN",
                "detected_languages": ["en-IN"],
                "speakers": ["Guest-1"],
                "full_text": "Chunk one recovered.",
                "segments": [{"start": 1.0, "end": 3.0, "text": "Chunk one recovered.", "speaker_id": "Guest-1"}],
            }
        if state["fail_chunk_2"]:
            raise RuntimeError("Transient chunk 2 failure")
        return {
            "language": "hi-IN",
            "detected_languages": ["hi-IN"],
            "speakers": ["Guest-2"],
            "full_text": "Chunk two finished.",
            "segments": [{"start": 2.0, "end": 4.0, "text": "Chunk two finished.", "speaker_id": "Guest-2"}],
        }

    monkeypatch.setattr(
        "app.worker.transcription_worker.transcribe_audio_with_diarization",
        _mock_diarized,
    )

    # First run checkpoints Chunk 1 and fails on Chunk 2.
    assert claim_next_job() == job.id
    process_transcription(job.id)

    db_session.expire_all()
    failed = db_session.query(Transcription).filter(Transcription.id == job.id).one()
    assert failed.status == "failed"
    assert failed.completed_chunks == 1
    assert failed.total_chunks == 2
    assert failed.last_completed_chunk == 0
    assert failed.language == "en-IN"
    assert len(failed.segments) == 1

    # Manual retry clears old segments AND resets checkpoint/language counters + indexing lease.
    failed.indexing_started_at = datetime.now(timezone.utc)
    db_session.commit()

    retry_resp = client.post(
        f"/recordings/{recording.id}/transcription/retry",
        headers=headers,
    )
    assert retry_resp.status_code == 202

    db_session.expire_all()
    retried = db_session.query(Transcription).filter(Transcription.id == job.id).one()
    assert retried.status == "pending"
    assert retried.indexing_started_at is None
    assert retried.enable_diarization is True
    assert retried.retry_count == 1
    assert retried.completed_chunks == 0
    assert retried.total_chunks == 0
    assert retried.last_completed_chunk is None
    assert retried.heartbeat_at is None
    assert retried.language is None
    assert retried.segments == []

    # Second run must restart cleanly from Chunk 1, NOT skip Chunk 1.
    state["fail_chunk_2"] = False
    state["calls"].clear()
    assert claim_next_job() == job.id
    process_transcription(job.id)

    assert state["calls"] == ["chunk_0000.wav", "chunk_0001.wav"]
    db_session.expire_all()
    completed = db_session.query(Transcription).filter(Transcription.id == job.id).one()
    assert completed.status == "completed"
    assert completed.enable_diarization is True
    assert completed.language == "hi-en"
    assert completed.completed_chunks == 2
    assert [(s.start_sec, s.end_sec, s.text, s.speaker_label) for s in completed.segments] == [
        (1.0, 3.0, "Chunk one recovered.", "Chunk-1:Guest-1"),
        (122.0, 124.0, "Chunk two finished.", "Chunk-2:Guest-2"),
    ]
