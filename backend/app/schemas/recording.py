
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class RecordingResponse(BaseModel):
    id: int
    title: str
    duration: float
    source: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class RecordingListItemResponse(RecordingResponse):
    transcription_status: str | None = None
    transcription_language: str | None = None
    enable_diarization: bool | None = None
    transcript_preview: str | None = None


class RecordingUpdate(BaseModel):
    title: str = Field(min_length=1, max_length=255)
