"""Recording upload, playback, management, and audio processing tests (Phase 8.1.4)."""

import json
import mimetypes
import subprocess
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest

from app.core.config import settings
from app.models.recording import Recording
from app.models.transcription import Transcription
from app.services.audio_processing import convert_to_wav


def _seed_recording(
    db_session,
    *,
    user_id: int,
    title: str,
    file_path: Path,
    duration: float = 5.0,
    source: str = "uploaded",
    created_at: datetime | None = None,
) -> Recording:
    """Insert a Recording row directly in DB for deterministic endpoint tests."""
    recording = Recording(
        user_id=user_id,
        title=title,
        file_path=str(file_path),
        duration=duration,
        source=source,
        created_at=created_at or datetime(2026, 1, 15, 10, 0, 0, tzinfo=timezone.utc),
    )
    db_session.add(recording)
    db_session.commit()
    db_session.refresh(recording)
    return recording


def test_r1_upload_recording_success_and_defaults(
    client,
    db_session,
    authenticated_user,
    temp_audio_storage,
    monkeypatch,
):
    user, headers = authenticated_user
    monkeypatch.setattr(
        "app.routers.recordings.get_audio_metadata",
        lambda _path: {
            "duration": 4.25,
            "codec": "pcm_s16le",
            "sample_rate": "16000",
            "channels": 1,
        },
    )

    wav_bytes = b"RIFF\x24\x00\x00\x00WAVEfmt mock-wav-content"
    resp_explicit = client.post(
        "/recordings/upload",
        data={"title": "  Morning Standup  ", "source": "recorded"},
        files={"file": ("standup_raw.WAV", wav_bytes, "audio/wav")},
        headers=headers,
    )

    assert resp_explicit.status_code == 201
    body1 = resp_explicit.json()
    assert set(body1.keys()) == {"id", "title", "duration", "source", "created_at"}
    assert body1["title"] == "Morning Standup"
    assert body1["duration"] == 4.25
    assert body1["source"] == "recorded"

    rec1 = db_session.query(Recording).filter(Recording.id == body1["id"]).one()
    assert rec1.user_id == user["id"]
    stored_path1 = Path(rec1.file_path)
    user_storage_dir = (temp_audio_storage / str(user["id"])).resolve()
    assert stored_path1.resolve().parent == user_storage_dir
    assert stored_path1.suffix == ".wav"
    assert stored_path1.is_file()
    assert stored_path1.read_bytes() == wav_bytes

    # Omitted title falls back to filename stem and default source='uploaded'
    mp3_bytes = b"ID3mock-mp3-content"
    resp_default = client.post(
        "/recordings/upload",
        files={"file": ("sprint_retro_notes.mp3", mp3_bytes, "audio/mpeg")},
        headers=headers,
    )

    assert resp_default.status_code == 201
    body2 = resp_default.json()
    assert body2["title"] == "sprint_retro_notes"
    assert body2["duration"] == 4.25
    assert body2["source"] == "uploaded"

    rec2 = db_session.query(Recording).filter(Recording.id == body2["id"]).one()
    stored_path2 = Path(rec2.file_path)
    assert stored_path2.resolve().parent == user_storage_dir
    assert stored_path2.suffix == ".mp3"
    assert stored_path2.read_bytes() == mp3_bytes


def test_r2_upload_validation_extension_empty_size_and_duration(
    client,
    db_session,
    authenticated_user,
    temp_audio_storage,
    monkeypatch,
):
    user, headers = authenticated_user
    user_storage_dir = temp_audio_storage / str(user["id"])

    mocked_duration = {"value": 3.0}
    monkeypatch.setattr(
        "app.routers.recordings.get_audio_metadata",
        lambda _path: {"duration": mocked_duration["value"]},
    )

    # 1. Disallowed extension -> 400
    bad_ext = client.post(
        "/recordings/upload",
        files={"file": ("notes.txt", b"plain text", "text/plain")},
        headers=headers,
    )
    assert bad_ext.status_code == 400
    assert bad_ext.json() == {"detail": "Unsupported audio format. Use MP3, WAV, M4A or WebM."}

    # 2. Whitespace-only explicit title -> 400
    blank_title = client.post(
        "/recordings/upload",
        data={"title": "   "},
        files={"file": ("sample.wav", b"wav-data", "audio/wav")},
        headers=headers,
    )
    assert blank_title.status_code == 400
    assert blank_title.json() == {"detail": "Title cannot be empty."}

    # 3. Empty (0-byte) audio file -> 400
    empty_file = client.post(
        "/recordings/upload",
        files={"file": ("empty.wav", b"", "audio/wav")},
        headers=headers,
    )
    assert empty_file.status_code == 400
    assert empty_file.json() == {"detail": "Uploaded file is empty."}

    # 4. Oversized upload using reduced MAX_AUDIO_SIZE_MB -> 400 & partial file cleaned up
    monkeypatch.setattr(settings, "MAX_AUDIO_SIZE_MB", 1)
    oversized_bytes = b"a" * (1024 * 1024 + 1)
    oversized = client.post(
        "/recordings/upload",
        files={"file": ("huge.wav", oversized_bytes, "audio/wav")},
        headers=headers,
    )
    assert oversized.status_code == 400
    assert oversized.json() == {"detail": "File exceeds the maximum upload size."}

    # 5. Exceeding maximum audio duration -> 400 & stored file unlinked
    mocked_duration["value"] = float(settings.MAX_AUDIO_DURATION_SECONDS + 1)
    too_long = client.post(
        "/recordings/upload",
        files={"file": ("long_meeting.wav", b"valid-header-bytes", "audio/wav")},
        headers=headers,
    )
    assert too_long.status_code == 400
    assert too_long.json() == {"detail": "Audio exceeds the maximum duration limit."}

    # Verify zero partial files remain and no Recording rows were committed
    remaining_files = list(user_storage_dir.iterdir()) if user_storage_dir.exists() else []
    assert remaining_files == []
    assert db_session.query(Recording).filter(Recording.user_id == user["id"]).count() == 0


def test_r3_list_and_rename_recordings(
    client,
    db_session,
    authenticated_user,
    temp_audio_storage,
):
    user, headers = authenticated_user

    # Unauthenticated list request -> 401
    unauth = client.get("/recordings/")
    assert unauth.status_code == 401
    assert unauth.headers.get("www-authenticate") == "Bearer"

    # Empty list initially
    empty_resp = client.get("/recordings/", headers=headers)
    assert empty_resp.status_code == 200
    assert empty_resp.json() == []

    user_dir = temp_audio_storage / str(user["id"])
    user_dir.mkdir(parents=True, exist_ok=True)
    t0 = datetime(2026, 2, 1, 9, 0, 0, tzinfo=timezone.utc)

    older = _seed_recording(
        db_session,
        user_id=user["id"],
        title="Older Call",
        file_path=user_dir / "older.wav",
        duration=12.0,
        created_at=t0,
    )
    newer = _seed_recording(
        db_session,
        user_id=user["id"],
        title="Newer Call",
        file_path=user_dir / "newer.mp3",
        duration=24.5,
        source="recorded",
        created_at=t0 + timedelta(hours=1),
    )

    list_resp = client.get("/recordings/", headers=headers)
    assert list_resp.status_code == 200
    items = list_resp.json()
    assert [item["id"] for item in items] == [newer.id, older.id]
    assert set(items[0].keys()) == {
        "id",
        "title",
        "duration",
        "source",
        "created_at",
        "transcription_status",
        "transcription_language",
        "enable_diarization",
        "transcript_preview",
    }
    assert items[0]["transcription_status"] is None
    assert items[0]["transcription_language"] is None
    assert items[0]["enable_diarization"] is None
    assert items[0]["transcript_preview"] is None

    # Rename with surrounding whitespace -> trimmed & persisted
    rename_resp = client.patch(
        f"/recordings/{older.id}",
        json={"title": "  Architecture Sync  "},
        headers=headers,
    )
    assert rename_resp.status_code == 200
    renamed = rename_resp.json()
    assert renamed["id"] == older.id
    assert renamed["title"] == "Architecture Sync"

    db_session.expire_all()
    refreshed = db_session.query(Recording).filter(Recording.id == older.id).one()
    assert refreshed.title == "Architecture Sync"

    # Whitespace-only title -> 400; empty string -> 422; unknown id -> 404
    ws_resp = client.patch(
        f"/recordings/{older.id}",
        json={"title": "   "},
        headers=headers,
    )
    assert ws_resp.status_code == 400
    assert ws_resp.json() == {"detail": "Title cannot be empty."}

    empty_title_resp = client.patch(
        f"/recordings/{older.id}",
        json={"title": ""},
        headers=headers,
    )
    assert empty_title_resp.status_code == 422

    not_found_resp = client.patch(
        "/recordings/999999",
        json={"title": "Missing"},
        headers=headers,
    )
    assert not_found_resp.status_code == 404
    assert not_found_resp.json() == {"detail": "Recording not found."}


def test_r4_authenticated_playback_and_missing_or_invalid_path(
    client,
    db_session,
    authenticated_user,
    temp_audio_storage,
):
    user, headers = authenticated_user
    user_dir = temp_audio_storage / str(user["id"])
    user_dir.mkdir(parents=True, exist_ok=True)

    stored_bytes = b"RIFF\x24\x00\x00\x00WAVEfmt playback-bytes-123"
    audio_file = user_dir / "playback_sample.wav"
    audio_file.write_bytes(stored_bytes)

    valid_rec = _seed_recording(
        db_session,
        user_id=user["id"],
        title="Playback Sample",
        file_path=audio_file,
    )
    missing_rec = _seed_recording(
        db_session,
        user_id=user["id"],
        title="Missing File",
        file_path=user_dir / "does_not_exist.wav",
    )
    outside_path = (temp_audio_storage.parent / "outside_storage.wav").resolve()
    outside_path.write_bytes(b"outside-secret")
    invalid_path_rec = _seed_recording(
        db_session,
        user_id=user["id"],
        title="Invalid Path",
        file_path=outside_path,
    )

    # Unauthenticated playback -> 401
    unauth = client.get(f"/recordings/{valid_rec.id}/audio")
    assert unauth.status_code == 401
    assert unauth.headers.get("www-authenticate") == "Bearer"

    # Valid authenticated playback returns exact bytes and FileResponse headers
    ok_resp = client.get(f"/recordings/{valid_rec.id}/audio", headers=headers)
    assert ok_resp.status_code == 200
    assert ok_resp.content == stored_bytes
    expected_mime, _ = mimetypes.guess_type(audio_file.name)
    assert ok_resp.headers["content-type"].startswith(expected_mime or "application/octet-stream")
    assert "playback_sample.wav" in ok_resp.headers.get("content-disposition", "")

    # Missing physical file inside storage -> 404
    missing_resp = client.get(f"/recordings/{missing_rec.id}/audio", headers=headers)
    assert missing_resp.status_code == 404
    assert missing_resp.json() == {"detail": "Audio file not found."}

    # Path resolving outside AUDIO_STORAGE_DIR -> 400
    invalid_resp = client.get(f"/recordings/{invalid_path_rec.id}/audio", headers=headers)
    assert invalid_resp.status_code == 400
    assert invalid_resp.json() == {"detail": "Invalid recording path."}


def test_r5_delete_recording_and_filesystem_cleanup(
    client,
    db_session,
    authenticated_user,
    temp_audio_storage,
):
    user, headers = authenticated_user
    user_dir = temp_audio_storage / str(user["id"])
    user_dir.mkdir(parents=True, exist_ok=True)

    audio_file = user_dir / "to_delete.wav"
    audio_file.write_bytes(b"RIFFmock-delete-me")

    rec = _seed_recording(
        db_session,
        user_id=user["id"],
        title="Delete Target",
        file_path=audio_file,
    )
    orphan_rec = _seed_recording(
        db_session,
        user_id=user["id"],
        title="Already Missing On Disk",
        file_path=user_dir / "already_gone.wav",
    )
    rec_id = rec.id
    orphan_id = orphan_rec.id

    del_resp = client.delete(f"/recordings/{rec_id}", headers=headers)
    assert del_resp.status_code == 200
    assert del_resp.json() == {"message": "Recording deleted successfully."}

    assert not audio_file.exists()
    db_session.expire_all()
    assert db_session.query(Recording).filter(Recording.id == rec_id).first() is None
    assert client.get(f"/recordings/{rec_id}/audio", headers=headers).status_code == 404

    # Deleting again returns 404
    assert client.delete(f"/recordings/{rec_id}", headers=headers).status_code == 404

    # Deleting a recording whose file is already missing on disk succeeds cleanly
    orphan_del = client.delete(f"/recordings/{orphan_id}", headers=headers)
    assert orphan_del.status_code == 200
    assert orphan_del.json() == {"message": "Recording deleted successfully."}
    assert client.get("/recordings/", headers=headers).json() == []


def test_r6_cross_user_recording_isolation(
    client,
    db_session,
    authenticated_user,
    second_authenticated_user,
    temp_audio_storage,
):
    user_a, headers_a = authenticated_user
    _, headers_b = second_authenticated_user

    user_a_dir = temp_audio_storage / str(user_a["id"])
    user_a_dir.mkdir(parents=True, exist_ok=True)
    owner_bytes = b"RIFFprivate-user-a-audio"
    owner_file = user_a_dir / "owner_private.wav"
    owner_file.write_bytes(owner_bytes)

    owner_rec = _seed_recording(
        db_session,
        user_id=user_a["id"],
        title="User A Private Recording",
        file_path=owner_file,
    )

    # User B cannot see, play, rename, or delete User A's recording
    list_b = client.get("/recordings/", headers=headers_b)
    assert list_b.status_code == 200
    assert list_b.json() == []

    audio_b = client.get(f"/recordings/{owner_rec.id}/audio", headers=headers_b)
    assert audio_b.status_code == 404
    assert audio_b.json() == {"detail": "Recording not found."}

    rename_b = client.patch(
        f"/recordings/{owner_rec.id}",
        json={"title": "Hijacked"},
        headers=headers_b,
    )
    assert rename_b.status_code == 404
    assert rename_b.json() == {"detail": "Recording not found."}

    delete_b = client.delete(f"/recordings/{owner_rec.id}", headers=headers_b)
    assert delete_b.status_code == 404
    assert delete_b.json() == {"detail": "Recording not found."}

    # Confirm User A's DB row and physical file remain untouched
    db_session.expire_all()
    persisted = db_session.query(Recording).filter(Recording.id == owner_rec.id).one()
    assert persisted.title == "User A Private Recording"
    assert owner_file.is_file()
    assert owner_file.read_bytes() == owner_bytes

    audio_a = client.get(f"/recordings/{owner_rec.id}/audio", headers=headers_a)
    assert audio_a.status_code == 200
    assert audio_a.content == owner_bytes


def _assert_upload_cleaned_up(db_session, temp_audio_storage: Path, user_id: int) -> None:
    """Verify failed uploads leave zero files in user storage and zero DB rows."""
    user_dir = temp_audio_storage / str(user_id)
    remaining = list(user_dir.iterdir()) if user_dir.exists() else []
    assert remaining == []
    assert db_session.query(Recording).filter(Recording.user_id == user_id).count() == 0


def test_r7_upload_ffprobe_timeout_and_missing_binary_cleanup(
    client,
    db_session,
    authenticated_user,
    temp_audio_storage,
    monkeypatch,
):
    user, headers = authenticated_user

    # 1. Primary ffprobe call times out -> 400 + cleanup
    def _timeout_primary(*args, **kwargs):
        raise subprocess.TimeoutExpired(cmd=args[0], timeout=30)

    monkeypatch.setattr("app.services.audio_processing.subprocess.run", _timeout_primary)
    timeout_resp = client.post(
        "/recordings/upload",
        files={"file": ("slow.wav", b"RIFFtimeout-wav", "audio/wav")},
        headers=headers,
    )
    assert timeout_resp.status_code == 400
    assert timeout_resp.json() == {"detail": "Audio inspection timed out."}
    _assert_upload_cleaned_up(db_session, temp_audio_storage, user["id"])

    # 2. Container/stream duration absent, packet-fallback ffprobe times out -> 400 + cleanup
    call_count = {"n": 0}

    def _timeout_packets(*args, **kwargs):
        call_count["n"] += 1
        if call_count["n"] == 1:
            return subprocess.CompletedProcess(
                args=args[0],
                returncode=0,
                stdout=json.dumps({
                    "format": {},
                    "streams": [{"codec_type": "audio", "codec_name": "opus"}],
                }),
                stderr="",
            )
        raise subprocess.TimeoutExpired(cmd=args[0], timeout=120)

    monkeypatch.setattr("app.services.audio_processing.subprocess.run", _timeout_packets)
    packet_timeout_resp = client.post(
        "/recordings/upload",
        files={"file": ("slow.webm", b"webm-no-header-duration", "audio/webm")},
        headers=headers,
    )
    assert packet_timeout_resp.status_code == 400
    assert packet_timeout_resp.json() == {"detail": "Audio duration inspection timed out."}
    _assert_upload_cleaned_up(db_session, temp_audio_storage, user["id"])

    # 3. Missing ffprobe binary raises FileNotFoundError -> upload catches Exception -> 500 + cleanup
    def _missing_ffprobe(*args, **kwargs):
        raise FileNotFoundError("ffprobe executable not found")

    monkeypatch.setattr("app.services.audio_processing.subprocess.run", _missing_ffprobe)
    missing_bin_resp = client.post(
        "/recordings/upload",
        files={"file": ("valid.wav", b"RIFFvalid-bytes", "audio/wav")},
        headers=headers,
    )
    assert missing_bin_resp.status_code == 500
    assert missing_bin_resp.json() == {"detail": "Unable to upload recording."}
    _assert_upload_cleaned_up(db_session, temp_audio_storage, user["id"])


def test_r8_upload_ffprobe_invalid_json_error_and_missing_audio_stream(
    client,
    db_session,
    authenticated_user,
    temp_audio_storage,
    monkeypatch,
):
    user, headers = authenticated_user

    # 1. FFprobe non-zero exit (CalledProcessError) -> 400
    def _ffprobe_error(*args, **kwargs):
        raise subprocess.CalledProcessError(returncode=1, cmd=args[0], stderr="Invalid data")

    monkeypatch.setattr("app.services.audio_processing.subprocess.run", _ffprobe_error)
    err_resp = client.post(
        "/recordings/upload",
        files={"file": ("corrupt.mp3", b"not-an-mp3", "audio/mpeg")},
        headers=headers,
    )
    assert err_resp.status_code == 400
    assert err_resp.json() == {"detail": "Unable to read this audio file."}
    _assert_upload_cleaned_up(db_session, temp_audio_storage, user["id"])

    # 2. Invalid JSON returned by FFprobe -> 400
    monkeypatch.setattr(
        "app.services.audio_processing.subprocess.run",
        lambda *args, **kwargs: subprocess.CompletedProcess(
            args=args[0],
            returncode=0,
            stdout="{not-valid-json",
            stderr="",
        ),
    )
    bad_json_resp = client.post(
        "/recordings/upload",
        files={"file": ("bad_json.wav", b"RIFFbad-json", "audio/wav")},
        headers=headers,
    )
    assert bad_json_resp.status_code == 400
    assert bad_json_resp.json() == {"detail": "Invalid audio metadata."}
    _assert_upload_cleaned_up(db_session, temp_audio_storage, user["id"])

    # 3. Missing audio stream (empty streams list or video-only stream) -> 400
    for metadata_payload in (
        {"format": {"duration": "5.0"}, "streams": []},
        {
            "format": {"duration": "5.0"},
            "streams": [{"codec_type": "video", "codec_name": "h264"}],
        },
        {},
    ):
        monkeypatch.setattr(
            "app.services.audio_processing.subprocess.run",
            lambda *args, payload=metadata_payload, **kwargs: subprocess.CompletedProcess(
                args=args[0],
                returncode=0,
                stdout=json.dumps(payload),
                stderr="",
            ),
        )
        no_stream_resp = client.post(
            "/recordings/upload",
            files={"file": ("video_only.webm", b"webm-video-only", "audio/webm")},
            headers=headers,
        )
        assert no_stream_resp.status_code == 400
        assert no_stream_resp.json() == {"detail": "The uploaded file contains no audio stream."}
        _assert_upload_cleaned_up(db_session, temp_audio_storage, user["id"])


def test_r9_upload_ffprobe_invalid_zero_unparseable_and_packet_duration(
    client,
    db_session,
    authenticated_user,
    temp_audio_storage,
    monkeypatch,
):
    user, headers = authenticated_user

    # 1. Zero, negative, non-finite, and unparseable durations with empty packets -> 400
    for bad_duration in ("0", "-1.5", "N/A", "nan", "inf"):
        call_seq = {"n": 0}

        def _bad_duration_run(*args, duration_val=bad_duration, **kwargs):
            call_seq["n"] += 1
            if call_seq["n"] == 1:
                payload = {
                    "format": {"duration": duration_val},
                    "streams": [{"codec_type": "audio", "duration": duration_val}],
                }
            else:
                payload = {"packets": []}
            return subprocess.CompletedProcess(
                args=args[0],
                returncode=0,
                stdout=json.dumps(payload),
                stderr="",
            )

        monkeypatch.setattr("app.services.audio_processing.subprocess.run", _bad_duration_run)
        resp = client.post(
            "/recordings/upload",
            files={"file": ("bad_dur.wav", b"RIFFbad-duration", "audio/wav")},
            headers=headers,
        )
        assert resp.status_code == 400
        assert resp.json() == {
            "detail": (
                "Unable to determine audio duration. "
                "The audio may be incomplete or unsupported."
            )
        }
        _assert_upload_cleaned_up(db_session, temp_audio_storage, user["id"])

    # 2. WebM packet-timestamp fallback succeeds when container & stream durations are N/A
    packet_seq = {"n": 0}

    def _packet_fallback_success(*args, **kwargs):
        packet_seq["n"] += 1
        if packet_seq["n"] == 1:
            payload = {
                "format": {"duration": "N/A"},
                "streams": [{"codec_type": "audio", "codec_name": "opus"}],
            }
        else:
            payload = {
                "packets": [
                    {"pts_time": "0.0", "duration_time": "1.5"},
                    {"pts_time": "1.5", "duration_time": "2.0"},
                ]
            }
        return subprocess.CompletedProcess(
            args=args[0],
            returncode=0,
            stdout=json.dumps(payload),
            stderr="",
        )

    monkeypatch.setattr("app.services.audio_processing.subprocess.run", _packet_fallback_success)
    ok_resp = client.post(
        "/recordings/upload",
        data={"title": "Packet Fallback WebM", "source": "recorded"},
        files={"file": ("browser_note.webm", b"webm-opus-packets", "audio/webm")},
        headers=headers,
    )
    assert ok_resp.status_code == 201
    assert ok_resp.json()["duration"] == 3.5
    assert db_session.query(Recording).filter(Recording.user_id == user["id"]).count() == 1


def test_r10_convert_to_wav_success_and_error_cleanup(
    temp_audio_storage,
    monkeypatch,
):
    source_path = temp_audio_storage / "source_clip.webm"
    source_path.write_bytes(b"mock-source-webm")
    output_path = temp_audio_storage / "converted" / "nested" / "output.wav"

    captured_calls = []

    def _mock_ffmpeg_success(cmd, **kwargs):
        captured_calls.append((cmd, kwargs))
        Path(cmd[-1]).write_bytes(b"RIFFconverted-pcm16-16khz-mono")
        return subprocess.CompletedProcess(args=cmd, returncode=0, stdout="", stderr="")

    monkeypatch.setattr("app.services.audio_processing.subprocess.run", _mock_ffmpeg_success)
    result_path = convert_to_wav(source_path, output_path)

    assert result_path == output_path
    assert output_path.is_file()
    assert len(captured_calls) == 1
    cmd, kwargs = captured_calls[0]
    assert cmd == [
        settings.FFMPEG_BINARY,
        "-y",
        "-i",
        str(source_path),
        "-vn",
        "-ac",
        "1",
        "-ar",
        "16000",
        "-c:a",
        "pcm_s16le",
        str(output_path),
    ]
    assert kwargs["check"] is True
    assert kwargs["timeout"] == 300

    # CalledProcessError -> ValueError & partial output unlinked
    def _mock_ffmpeg_failed(cmd, **kwargs):
        Path(cmd[-1]).write_bytes(b"partial-corrupt-output")
        raise subprocess.CalledProcessError(returncode=1, cmd=cmd, stderr="ffmpeg failed")

    monkeypatch.setattr("app.services.audio_processing.subprocess.run", _mock_ffmpeg_failed)
    with pytest.raises(ValueError, match="Unable to convert this audio file."):
        convert_to_wav(source_path, output_path)
    assert not output_path.exists()

    # TimeoutExpired -> ValueError & partial output unlinked
    def _mock_ffmpeg_timeout(cmd, **kwargs):
        Path(cmd[-1]).write_bytes(b"partial-timeout-output")
        raise subprocess.TimeoutExpired(cmd=cmd, timeout=300)

    monkeypatch.setattr("app.services.audio_processing.subprocess.run", _mock_ffmpeg_timeout)
    with pytest.raises(ValueError, match="Audio conversion timed out."):
        convert_to_wav(source_path, output_path)
    assert not output_path.exists()

    # Missing ffmpeg executable -> propagates FileNotFoundError
    def _mock_ffmpeg_missing(cmd, **kwargs):
        raise FileNotFoundError("ffmpeg executable not found")

    monkeypatch.setattr("app.services.audio_processing.subprocess.run", _mock_ffmpeg_missing)
    with pytest.raises(FileNotFoundError):
        convert_to_wav(source_path, output_path)
    assert not output_path.exists()


@pytest.mark.parametrize("raw_stdout", ["null", "[]"])
def test_r11_upload_ffprobe_non_object_json_returns_400(
    client,
    db_session,
    authenticated_user,
    temp_audio_storage,
    monkeypatch,
    raw_stdout,
):
    user, headers = authenticated_user

    monkeypatch.setattr(
        "app.services.audio_processing.subprocess.run",
        lambda *args, stdout=raw_stdout, **kwargs: subprocess.CompletedProcess(
            args=args[0],
            returncode=0,
            stdout=stdout,
            stderr="",
        ),
    )

    resp = client.post(
        "/recordings/upload",
        files={"file": ("non_object_metadata.wav", b"RIFFnon-object-json", "audio/wav")},
        headers=headers,
    )

    _assert_upload_cleaned_up(db_session, temp_audio_storage, user["id"])
    assert resp.status_code == 400
    assert resp.json() == {"detail": "Invalid audio metadata."}


def test_r12_list_recordings_includes_transcription_summary_and_owner_isolation(
    client,
    db_session,
    authenticated_user,
    second_authenticated_user,
    temp_audio_storage,
):
    user_a, headers_a = authenticated_user
    user_b, headers_b = second_authenticated_user

    user_a_dir = temp_audio_storage / str(user_a["id"])
    user_b_dir = temp_audio_storage / str(user_b["id"])
    user_a_dir.mkdir(parents=True, exist_ok=True)
    user_b_dir.mkdir(parents=True, exist_ok=True)

    t0 = datetime(2026, 3, 1, 10, 0, 0, tzinfo=timezone.utc)

    rec_none = _seed_recording(
        db_session,
        user_id=user_a["id"],
        title="No Transcription Yet",
        file_path=user_a_dir / "none.wav",
        duration=8.0,
        source="recorded",
        created_at=t0,
    )
    rec_pending = _seed_recording(
        db_session,
        user_id=user_a["id"],
        title="Pending Code Mixed",
        file_path=user_a_dir / "pending.wav",
        duration=15.0,
        source="uploaded",
        created_at=t0 + timedelta(minutes=1),
    )
    rec_failed = _seed_recording(
        db_session,
        user_id=user_a["id"],
        title="Failed Job",
        file_path=user_a_dir / "failed.wav",
        duration=10.0,
        source="uploaded",
        created_at=t0 + timedelta(minutes=2),
    )
    rec_completed = _seed_recording(
        db_session,
        user_id=user_a["id"],
        title="Completed Long Transcript",
        file_path=user_a_dir / "completed.mp3",
        duration=45.0,
        source="tts",
        created_at=t0 + timedelta(minutes=3),
    )
    rec_other = _seed_recording(
        db_session,
        user_id=user_b["id"],
        title="User B Completed",
        file_path=user_b_dir / "other.wav",
        duration=12.0,
        source="recorded",
        created_at=t0 + timedelta(minutes=4),
    )

    long_text = (
        "Welcome   to   the   quarterly   VoiceNote   product   sync.\n"
        "We finalized multilingual transcription support, speaker labels, "
        "SRT subtitle exports, and action item tracking across recordings."
    )
    db_session.add_all(
        [
            Transcription(
                recording_id=rec_pending.id,
                requested_language="hi-en",
                language=None,
                enable_diarization=True,
                status="pending",
            ),
            Transcription(
                recording_id=rec_failed.id,
                requested_language="en-IN",
                language="en-IN",
                enable_diarization=False,
                status="failed",
                full_text="Stale text should not be exposed",
            ),
            Transcription(
                recording_id=rec_completed.id,
                requested_language=None,
                language="en-IN",
                enable_diarization=False,
                status="completed",
                full_text=long_text,
            ),
            Transcription(
                recording_id=rec_other.id,
                requested_language="gu-IN",
                language="gu-IN",
                enable_diarization=True,
                status="completed",
                full_text="Private User B transcript text.",
            ),
        ]
    )
    db_session.commit()

    resp_a = client.get("/recordings/", headers=headers_a)
    assert resp_a.status_code == 200
    items_a = resp_a.json()
    assert [item["id"] for item in items_a] == [
        rec_completed.id,
        rec_failed.id,
        rec_pending.id,
        rec_none.id,
    ]

    by_id = {item["id"]: item for item in items_a}

    assert by_id[rec_none.id]["transcription_status"] is None
    assert by_id[rec_none.id]["transcription_language"] is None
    assert by_id[rec_none.id]["enable_diarization"] is None
    assert by_id[rec_none.id]["transcript_preview"] is None

    assert by_id[rec_pending.id]["transcription_status"] == "pending"
    assert by_id[rec_pending.id]["transcription_language"] == "hi-en"
    assert by_id[rec_pending.id]["enable_diarization"] is True
    assert by_id[rec_pending.id]["transcript_preview"] is None

    assert by_id[rec_failed.id]["transcription_status"] == "failed"
    assert by_id[rec_failed.id]["transcription_language"] == "en-IN"
    assert by_id[rec_failed.id]["enable_diarization"] is False
    assert by_id[rec_failed.id]["transcript_preview"] is None

    completed_item = by_id[rec_completed.id]
    assert completed_item["transcription_status"] == "completed"
    assert completed_item["transcription_language"] == "en-IN"
    assert completed_item["enable_diarization"] is False
    preview = completed_item["transcript_preview"]
    assert preview is not None
    assert len(preview) <= 160
    assert preview.endswith("…")
    assert "  " not in preview
    assert "\n" not in preview

    # Owner isolation check for user B
    resp_b = client.get("/recordings/", headers=headers_b)
    assert resp_b.status_code == 200
    items_b = resp_b.json()
    assert [item["id"] for item in items_b] == [rec_other.id]
    assert items_b[0]["transcription_language"] == "gu-IN"
    assert items_b[0]["transcript_preview"] == "Private User B transcript text."
