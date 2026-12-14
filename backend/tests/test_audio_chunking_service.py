
import subprocess

import pytest

from app.services.audio_chunking_service import split_audio_into_chunks


def test_split_audio_into_chunks(monkeypatch, tmp_path):
    audio_file = tmp_path / "recording.wav"
    audio_file.write_bytes(b"test audio")

    output_dir = tmp_path / "chunks"

    # Mock audio duration: 720 seconds.
    monkeypatch.setattr(
        "app.services.audio_processing.get_audio_metadata",
        lambda path: {"duration": 720.0},
    )

    # Mock FFmpeg so no actual conversion is needed.
    def mock_run(command, **kwargs):
        output_path = command[-1]
        with open(output_path, "wb") as file:
            file.write(b"mock wav data")

    monkeypatch.setattr(
        "app.services.audio_chunking_service.subprocess.run",
        mock_run,
    )

    chunks = split_audio_into_chunks(
        audio_file,
        output_dir,
        chunk_duration=300,
    )

    assert len(chunks) == 3

    assert chunks[0]["start_sec"] == 0
    assert chunks[0]["end_sec"] == 300

    assert chunks[1]["start_sec"] == 300
    assert chunks[1]["end_sec"] == 600

    assert chunks[2]["start_sec"] == 600
    assert chunks[2]["end_sec"] == 720

    assert all(chunk["file_path"].exists() for chunk in chunks)


def test_split_audio_into_chunks_invalid_duration(tmp_path):
    audio_file = tmp_path / "recording.wav"
    audio_file.write_bytes(b"test audio")

    with pytest.raises(ValueError, match="Chunk duration"):
        split_audio_into_chunks(
            audio_file,
            tmp_path / "chunks",
            chunk_duration=0,
        )


def test_split_audio_into_chunks_rejects_boolean_duration(tmp_path):
    audio_file = tmp_path / "recording.wav"
    audio_file.write_bytes(b"test audio")

    with pytest.raises(ValueError, match="Chunk duration"):
        split_audio_into_chunks(
            audio_file,
            tmp_path / "chunks",
            chunk_duration=True,
        )


def test_split_audio_into_chunks_missing_file(tmp_path):
    with pytest.raises(FileNotFoundError):
        split_audio_into_chunks(
            tmp_path / "missing.wav",
            tmp_path / "chunks",
        )


def test_split_audio_into_chunks_ffmpeg_failure(monkeypatch, tmp_path):
    audio_file = tmp_path / "recording.wav"
    audio_file.write_bytes(b"test audio")

    output_dir = tmp_path / "chunks"

    monkeypatch.setattr(
        "app.services.audio_processing.get_audio_metadata",
        lambda path: {"duration": 300.0},
    )

    def mock_run(command, **kwargs):
        raise subprocess.CalledProcessError(
            returncode=1,
            cmd=command,
        )

    monkeypatch.setattr(
        "app.services.audio_chunking_service.subprocess.run",
        mock_run,
    )

    with pytest.raises(ValueError, match="Unable to split"):
        split_audio_into_chunks(
            audio_file,
            output_dir,
            chunk_duration=300,
        )

    assert not (output_dir / "chunk_0000.wav").exists()
