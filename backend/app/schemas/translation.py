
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
