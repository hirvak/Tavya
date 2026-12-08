"""Transcription worker integration tests against voicenote_test (Phase 8.1.5 Batch 1)."""

from datetime import datetime, timedelta, timezone
from pathlib import Path
from uuid import uuid4

from app.models.recording import Recording
from app.models.transcript_segment import TranscriptSegment
from app.models.transcription import Transcription
from app.worker.transcription_worker import (
    claim_next_job,
    process_transcription,
    recover_interrupted_jobs,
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
        status=status,
        created_at=created_at or datetime(2026, 3, 1, 10, 0, 0, tzinfo=timezone.utc),
        processing_started_at=processing_started_at,
        error_message=error_message,
        full_text=full_text,
    )
    db_session.add(transcription)
    db_session.commit()
    db_session.refresh(recording)
    db_session.refresh(transcription)
    return recording, transcription, audio_path


def _processing_temp_files(temp_audio_storage: Path) -> list[Path]:
    processing_dir = temp_audio_storage / "_processing"
    if not processing_dir.exists():
        return []
    return list(processing_dir.iterdir())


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

    def _mock_transcribe_audio(*, audio_file_path, language):
        assert Path(audio_file_path) == recorded_calls["temp_wav"]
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

    monkeypatch.setattr("app.worker.transcription_worker.convert_to_wav", _mock_convert_to_wav)
    monkeypatch.setattr("app.worker.transcription_worker.transcribe_audio", _mock_transcribe_audio)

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
    # Known Phase 8.1.5 regression target: worker currently stores raw str(exc)[:2000]
    # instead of sanitizing internal/SDK exceptions into user-safe messages.
    assert updated.error_message == "Azure Speech recognition failed: simulated outage"
    assert updated.processing_started_at is None
    assert updated.completed_at is None
    assert not captured_temp["path"].exists()
    assert _processing_temp_files(temp_audio_storage) == []
    assert db_session.query(TranscriptSegment).filter(TranscriptSegment.transcription_id == job.id).count() == 0


def test_w7_recover_interrupted_jobs_requeues_processing_and_preserves_others(
    db_session,
    authenticated_user,
    temp_audio_storage,
):
    user, _ = authenticated_user
    t0 = datetime(2026, 3, 4, 9, 0, 0, tzinfo=timezone.utc)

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

    # Known Phase 8.1.5 regression target: recover_interrupted_jobs() currently requeues
    # every 'processing' row unconditionally without a processing_started_at lease threshold.
    recover_interrupted_jobs()

    db_session.expire_all()
    expected_msg = (
        "Previous worker stopped before completing this job. "
        "Job has been queued again."
    )
    for job_id in (proc_1.id, proc_2.id):
        recovered = db_session.query(Transcription).filter(Transcription.id == job_id).one()
        assert recovered.status == "pending"
        assert recovered.processing_started_at is None
        assert recovered.error_message == expected_msg

    pending_row = db_session.query(Transcription).filter(Transcription.id == existing_pending.id).one()
    assert pending_row.status == "pending"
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
