
from pathlib import Path
from uuid import uuid4

from fastapi import UploadFile

from app.core.config import settings


def get_user_storage_dir(user_id: int) -> Path:
    """Return the audio storage directory for a user."""
    user_dir = settings.AUDIO_STORAGE_DIR / str(user_id)
    user_dir.mkdir(parents=True, exist_ok=True)
    return user_dir


def generate_audio_filename(extension: str) -> str:
    """Generate a unique filename for an audio file."""
    extension = extension.lower().lstrip(".")
    return f"{uuid4().hex}.{extension}"


async def save_audio_file(
    file: UploadFile,
    user_id: int,
    extension: str,
    max_bytes: int,
) -> Path:
    """Save an uploaded audio file with a size limit."""

    user_dir = get_user_storage_dir(user_id)
    filename = generate_audio_filename(extension)
    file_path = user_dir / filename

    total_size = 0

    try:
        with file_path.open("wb") as destination:
            while chunk := await file.read(1024 * 1024):
                total_size += len(chunk)

                if total_size > max_bytes:
                    raise ValueError(
                        "File exceeds the maximum upload size."
                    )

                destination.write(chunk)

        if total_size == 0:
            raise ValueError("Uploaded file is empty.")

    except Exception:
        file_path.unlink(missing_ok=True)
        raise

    finally:
        await file.close()

    return file_path


def get_audio_file_path(user_id: int, filename: str) -> Path:
    """Get a safe audio file path belonging to a user."""
    user_dir = get_user_storage_dir(user_id)
    file_path = (user_dir / filename).resolve()

    if file_path.parent != user_dir.resolve():
        raise ValueError("Invalid audio filename")

    return file_path


def delete_audio_file(file_path: str | Path) -> None:
    """Delete an audio file from disk if it exists."""
    path = Path(file_path)
    path.unlink(missing_ok=True)



def save_audio_bytes(
    audio_data: bytes,
    user_id: int,
    extension: str,
    max_bytes: int,
) -> Path:
    """Save generated audio bytes to a user's storage directory."""

    if not audio_data:
        raise ValueError("Generated audio is empty.")

    if len(audio_data) > max_bytes:
        raise ValueError(
            "Generated audio exceeds the maximum file size."
        )

    user_dir = get_user_storage_dir(user_id)
    filename = generate_audio_filename(extension)
    file_path = user_dir / filename

    try:
        with file_path.open("wb") as destination:
            destination.write(audio_data)

    except Exception:
        file_path.unlink(missing_ok=True)
        raise

    return file_path
