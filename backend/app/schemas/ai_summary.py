
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


SupportedLanguage = Literal["en", "hi", "gu"]


class AISummaryResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    summary: str = Field(
        min_length=1,
        description="A concise summary of the transcript.",
    )

    key_points: list[str] = Field(
        description="Important points extracted from the transcript.",
    )

    action_items: list[str] = Field(
        description="Tasks or actions identified in the transcript.",
    )

    language: SupportedLanguage


class AISummaryRequest(BaseModel):
    language: SupportedLanguage = Field(
        description="Language in which the summary should be generated.",
    )
