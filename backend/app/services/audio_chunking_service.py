
import math
import subprocess
from pathlib import Path

from app.core.config import settings


def split_audio_into_chunks(
    audio_file_path: str | Path,
    output_dir: str | Path,
    chunk_duration: int | None = None,
) -> list[dict]:
    """
    Split a normalized WAV file into smaller WAV chunks.

    Returns metadata for each chunk, including its index,
    starting timestamp, ending timestamp, and file path.
    """

    audio_file_path = Path(audio_file_path)
    output_dir = Path(output_dir)

    if not audio_file_path.is_file():
        raise FileNotFoundError("Audio file does not exist.")

    if chunk_duration is None:
        chunk_duration = settings.TRANSCRIPTION_CHUNK_DURATION_SECONDS

    if (
        isinstance(chunk_duration, bool)
        or not isinstance(chunk_duration, int)
        or chunk_duration <= 0
    ):
        raise ValueError("Chunk duration must be a positive integer.")

    output_dir.mkdir(parents=True, exist_ok=True)

    # Get the normalized audio duration.
    from app.services.audio_processing import get_audio_metadata

    duration = get_audio_metadata(audio_file_path)["duration"]

    total_chunks = math.ceil(duration / chunk_duration)
    chunks = []

    for index in range(total_chunks):
        start_sec = index * chunk_duration
        end_sec = min(start_sec + chunk_duration, duration)

        chunk_path = output_dir / f"chunk_{index:04d}.wav"

        command = [
            settings.FFMPEG_BINARY,
            "-y",
            "-ss", str(start_sec),
            "-i", str(audio_file_path),
            "-t", str(end_sec - start_sec),
            "-vn",
            "-ac", "1",
            "-ar", "16000",
            "-c:a", "pcm_s16le",
            str(chunk_path),
        ]

        try:
            subprocess.run(
                command,
                capture_output=True,
                text=True,
                check=True,
                timeout=300,
            )

        except subprocess.TimeoutExpired as exc:
            chunk_path.unlink(missing_ok=True)
            raise ValueError("Audio chunking timed out.") from exc

        except subprocess.CalledProcessError as exc:
            chunk_path.unlink(missing_ok=True)
            raise ValueError("Unable to split audio into chunks.") from exc

        chunks.append({
            "chunk_index": index,
            "start_sec": round(start_sec, 3),
            "end_sec": round(end_sec, 3),
            "file_path": chunk_path,
        })

    return chunks
