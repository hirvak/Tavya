
from datetime import datetime

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    field_validator,
)

from app.core.transcription_languages import (
    is_supported_transcription_language,
    normalize_transcription_language,
)


class TranscriptionCreate(BaseModel):
    language: str | None = Field(
        default=None,
        max_length=10,
    )
    enable_diarization: bool = False

    @field_validator("language")
    @classmethod
    def validate_language(cls, value: str | None) -> str | None:
        normalized = normalize_transcription_language(value)
        if not is_supported_transcription_language(normalized):
            raise ValueError(
                f"Unsupported language: {value}. Choose en-IN, hi-IN, gu-IN, "
                "hi-en, gu-en, or null for automatic detection."
            )
        return normalized


class TranscriptSegmentResponse(BaseModel):
    id: int
    start_sec: float
    end_sec: float
    text: str

    model_config = ConfigDict(from_attributes=True)


class TranscriptionSegmentItem(TranscriptSegmentResponse):
    speaker_label: str | None = None


class TranscriptionResponse(BaseModel):
    id: int
    recording_id: int
    requested_language: str | None
    language: str | None
    enable_diarization: bool = False
    status: str
    error_message: str | None
    retry_count: int
    full_text: str | None
    created_at: datetime
    completed_at: datetime | None
    indexing_status: str | None = None
    indexing_error: str | None = None
    indexing_attempts: int = 0
    indexed_at: datetime | None = None
    segments: list[TranscriptionSegmentItem] = Field(
        default_factory=list
    )

    model_config = ConfigDict(from_attributes=True)


class TranscriptSegmentUpdate(BaseModel):
    text: str = Field(
        min_length=1,
        max_length=10000,
    )

    @field_validator("text")
    @classmethod
    def validate_text(cls, value: str) -> str:
        value = value.strip()

        if not value:
            raise ValueError("Transcript text cannot be empty.")

        return value
