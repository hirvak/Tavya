
from pydantic import BaseModel, Field, ConfigDict


class TranscriptSearchItem(BaseModel):
    recording_id: int
    recording_title: str
    segment_id: int
    start_sec: float
    end_sec: float
    text: str
    language: str | None

    model_config = ConfigDict(from_attributes=True)


class TranscriptSearchResponse(BaseModel):
    items: list[TranscriptSearchItem] = Field(default_factory=list)
    total: int
    page: int
    page_size: int
