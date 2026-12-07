
from pydantic import BaseModel, Field

from app.schemas.recording import RecordingResponse


class TTSSynthesizeRequest(BaseModel):
    text: str = Field(min_length=1, max_length=5000)
    voice_name: str = Field(min_length=1, max_length=100)
    title: str | None = Field(default=None, max_length=255)

    # None enables automatic source-language detection.
    source_language: str | None = Field(
        default=None,
        pattern="^(en|hi|gu)$",
    )


class TTSVoiceResponse(BaseModel):
    voice_name: str
    locale: str
    language: str
    display_name: str
    gender: str
    is_default: bool


class TTSSynthesizeResponse(RecordingResponse):
    original_text: str
    translated_text: str
    source_language: str | None
    target_language: str
    voice_name: str
