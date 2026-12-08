
import json
import math
import subprocess
from pathlib import Path

from app.core.config import settings


def _parse_duration(value) -> float | None:
    """Convert a duration value into a valid positive number."""

    if value is None:
        return None

    try:
        duration = float(value)
    except (TypeError, ValueError):
        return None

    if not math.isfinite(duration) or duration <= 0:
        return None

    return duration


def _parse_ffprobe_json(raw_output: str, error_message: str) -> dict:
    """Parse FFprobe stdout and require a top-level JSON object."""
    try:
        parsed = json.loads(raw_output)
    except json.JSONDecodeError as exc:
        raise ValueError(error_message) from exc

    if not isinstance(parsed, dict):
        raise ValueError(error_message)

    return parsed


def _get_duration_from_packets(file_path: Path) -> float | None:
    """
    Calculate audio duration from packet timestamps.

    This is a fallback for files such as browser-generated WebM
    recordings that may not contain container duration metadata.
    """

    command = [
        settings.FFPROBE_BINARY,
        "-v", "error",
        "-select_streams", "a:0",
        "-show_packets",
        "-show_entries", "packet=pts_time,duration_time",
        "-of", "json",
        str(file_path),
    ]

    try:
        result = subprocess.run(
            command,
            capture_output=True,
            text=True,
            check=True,
            timeout=120,
        )

    except subprocess.TimeoutExpired as exc:
        raise ValueError("Audio duration inspection timed out.") from exc
    except subprocess.CalledProcessError as exc:
        raise ValueError("Unable to inspect audio packets.") from exc

    packet_data = _parse_ffprobe_json(result.stdout, "Invalid audio packet metadata.")
    packets = packet_data.get("packets", [])

    if not isinstance(packets, list):
        raise ValueError("Invalid audio packet metadata.")

    if not packets:
        return None

    first_timestamp = None
    last_end_timestamp = None

    for packet in packets:
        if not isinstance(packet, dict):
            raise ValueError("Invalid audio packet metadata.")

        timestamp = _parse_duration(packet.get("pts_time"))

        # Packet timestamps can be zero or negative, so parse them
        # separately rather than using the positive-duration helper.
        if packet.get("pts_time") is not None:
            try:
                timestamp = float(packet["pts_time"])
                if not math.isfinite(timestamp):
                    continue
            except (TypeError, ValueError):
                continue
        else:
            continue

        packet_duration = _parse_duration(packet.get("duration_time")) or 0.0

        if first_timestamp is None or timestamp < first_timestamp:
            first_timestamp = timestamp

        packet_end = timestamp + packet_duration

        if last_end_timestamp is None or packet_end > last_end_timestamp:
            last_end_timestamp = packet_end

    if first_timestamp is None or last_end_timestamp is None:
        return None

    duration = last_end_timestamp - first_timestamp

    if not math.isfinite(duration) or duration <= 0:
        return None

    return duration


def get_audio_metadata(file_path: str | Path) -> dict:
    """Inspect an audio file and return its duration and audio details."""

    file_path = Path(file_path)

    command = [
        settings.FFPROBE_BINARY,
        "-v", "error",
        "-show_entries",
        "format=duration:stream=codec_type,codec_name,sample_rate,channels,duration",
        "-of", "json",
        str(file_path),
    ]

    try:
        result = subprocess.run(
            command,
            capture_output=True,
            text=True,
            check=True,
            timeout=30,
        )

    except subprocess.TimeoutExpired as exc:
        raise ValueError("Audio inspection timed out.") from exc
    except subprocess.CalledProcessError as exc:
        raise ValueError("Unable to read this audio file.") from exc

    metadata = _parse_ffprobe_json(result.stdout, "Invalid audio metadata.")
    streams = metadata.get("streams", [])

    if not isinstance(streams, list):
        raise ValueError("Invalid audio metadata.")

    audio_streams = [
        stream
        for stream in streams
        if isinstance(stream, dict) and stream.get("codec_type") == "audio"
    ]

    if not audio_streams:
        raise ValueError("The uploaded file contains no audio stream.")

    # First try the container duration.
    format_info = metadata.get("format")
    duration = (
        _parse_duration(format_info.get("duration"))
        if isinstance(format_info, dict)
        else None
    )

    # Some formats expose duration at the audio stream level instead.
    if duration is None:
        duration = _parse_duration(
            audio_streams[0].get("duration")
        )

    # Browser-generated WebM may not expose either duration.
    # Calculate it from the audio packet timestamps instead.
    if duration is None:
        duration = _get_duration_from_packets(file_path)

    if duration is None:
        raise ValueError(
            "Unable to determine audio duration. "
            "The audio may be incomplete or unsupported."
        )

    return {
        "duration": duration,
        "codec": audio_streams[0].get("codec_name"),
        "sample_rate": audio_streams[0].get("sample_rate"),
        "channels": audio_streams[0].get("channels"),
    }


def convert_to_wav(
    source_path: str | Path,
    output_path: str | Path,
) -> Path:
    """Convert audio to 16 kHz, mono, 16-bit PCM WAV."""

    source_path = Path(source_path)
    output_path = Path(output_path)

    output_path.parent.mkdir(parents=True, exist_ok=True)

    command = [
        settings.FFMPEG_BINARY,
        "-y",
        "-i", str(source_path),
        "-vn",
        "-ac", "1",
        "-ar", "16000",
        "-c:a", "pcm_s16le",
        str(output_path),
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
        output_path.unlink(missing_ok=True)
        raise ValueError("Audio conversion timed out.") from exc

    except subprocess.CalledProcessError as exc:
        output_path.unlink(missing_ok=True)
        raise ValueError("Unable to convert this audio file.") from exc

    return output_path
