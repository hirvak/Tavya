from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    DATABASE_URL: str
    SECRET_KEY: str

    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30

    # Audio configuration
    AUDIO_STORAGE_DIR: Path = BASE_DIR / "storage" / "audio"
    MAX_AUDIO_SIZE_MB: int = 50
    MAX_AUDIO_DURATION_SECONDS: int = 7200

    # FFmpeg configuration
    FFMPEG_BINARY: str = "ffmpeg"
    FFPROBE_BINARY: str = "ffprobe"

    model_config = SettingsConfigDict(
        env_file=".env",
        extra="ignore",
    )

    AZURE_SPEECH_KEY: str | None = None
    AZURE_SPEECH_REGION: str | None = None


settings = Settings()