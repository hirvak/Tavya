
from pathlib import Path

from pydantic import Field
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

    # Worker configuration
    TRANSCRIPTION_CHUNK_DURATION_SECONDS: int = Field(
        default=300,
        ge=60,
        le=600,
    )
    WORKER_POLL_INTERVAL_SECONDS: int = Field(default=3, ge=1)
    WORKER_STALE_JOB_SECONDS: int = Field(default=900, ge=1)
    WORKER_RECOVERY_INTERVAL_SECONDS: int = Field(default=60, ge=1)

    # Azure Speech configuration (STT + TTS)
    AZURE_SPEECH_KEY: str | None = None
    AZURE_SPEECH_REGION: str | None = None

    # Azure Translator configuration
    AZURE_TRANSLATOR_KEY: str | None = None
    AZURE_TRANSLATOR_ENDPOINT: str = (
        "https://api.cognitive.microsofttranslator.com"
    )
    AZURE_TRANSLATOR_REGION: str | None = None

    # Azure OpenAI configuration
    AZURE_OPENAI_API_KEY: str | None = None
    AZURE_OPENAI_ENDPOINT: str | None = None
    AZURE_OPENAI_CHAT_DEPLOYMENT: str = "gpt-4.1-mini"
    AZURE_OPENAI_TIMEOUT_SECONDS: int = Field(default=60, ge=1)

    AZURE_OPENAI_EMBEDDING_DEPLOYMENT: str = "text-embedding-3-large"
    AI_CREDENTIALS_ENCRYPTION_KEY: str | None = None

    # Rate limiting & reverse-proxy settings
    RATE_LIMIT_ENABLED: bool = True
    TRUSTED_PROXY_COUNT: int = Field(default=0, ge=0)
    RATE_LIMIT_AUTH_LOGIN_MAX: int = Field(default=15, ge=1)
    RATE_LIMIT_AUTH_LOGIN_WINDOW_SECONDS: int = Field(default=60, ge=1)
    RATE_LIMIT_AUTH_REGISTER_MAX: int = Field(default=10, ge=1)
    RATE_LIMIT_AUTH_REGISTER_WINDOW_SECONDS: int = Field(default=300, ge=1)
    RATE_LIMIT_UPLOAD_MAX: int = Field(default=20, ge=1)
    RATE_LIMIT_UPLOAD_WINDOW_SECONDS: int = Field(default=300, ge=1)
    RATE_LIMIT_TTS_MAX: int = Field(default=20, ge=1)
    RATE_LIMIT_TTS_WINDOW_SECONDS: int = Field(default=300, ge=1)
    RATE_LIMIT_BYOK_ADMIN_MAX: int = Field(default=12, ge=1)
    RATE_LIMIT_BYOK_ADMIN_WINDOW_SECONDS: int = Field(default=300, ge=1)
    RATE_LIMIT_AI_MAX: int = Field(default=30, ge=1)
    RATE_LIMIT_AI_WINDOW_SECONDS: int = Field(default=60, ge=1)

    model_config = SettingsConfigDict(
        env_file=".env",
        extra="ignore",
    )


settings = Settings()
