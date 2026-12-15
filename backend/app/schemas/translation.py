from typing import Literal

from pydantic import BaseModel, Field


class TranslationRequest(BaseModel):
    text: str = Field(min_length=1, max_length=5000)

    # Optional: None means automatic language detection.
    source_language: str | None = Field(
        default=None,
        pattern="^(en|hi|gu)$",
    )

    target_language: str = Field(
        pattern="^(en|hi|gu)$",
    )


class TranslationResponse(BaseModel):
    original_text: str
    translated_text: str
    source_language: str | None
    target_language: str


class SegmentTranslationRequest(BaseModel):
    source_language: Literal["en", "hi", "gu"] | None = None
    target_language: Literal["en", "hi", "gu"]
    force_refresh: bool = False


class TranslatedSegmentResponse(BaseModel):
    segment_id: int
    start_sec: float
    end_sec: float
    original_text: str
    translated_text: str | None
    source_language: str | None
    target_language: str


class TranscriptionTranslationResponse(BaseModel):
    recording_id: int
    transcription_id: int
    target_language: str
    source_language: str | None
    translated_text: str
    translated_segment_count: int
    total_segment_count: int
    cached_segment_count: int
    segments: list[TranslatedSegmentResponse]
