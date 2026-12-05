
from datetime import datetime

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    field_validator,
)


class TranscriptionCreate(BaseModel):
    language: str | None = Field(
        default=None,
        max_length=10,
    )


class TranscriptSegmentResponse(BaseModel):
    id: int
    start_sec: float
    end_sec: float
    text: str

    model_config = ConfigDict(from_attributes=True)


class TranscriptionResponse(BaseModel):
    id: int
    recording_id: int
    requested_language: str | None
    language: str | None
    status: str
    error_message: str | None
    retry_count: int
    full_text: str | None
    created_at: datetime
    completed_at: datetime | None
    segments: list[TranscriptSegmentResponse] = Field(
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
