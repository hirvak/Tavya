
from typing import Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    ValidationInfo,
    field_validator,
)


AINoteType = Literal[
    "detailed",
    "meeting",
    "study",
]

SupportedLanguage = Literal[
    "en",
    "hi",
    "gu",
]


class AINoteRequest(BaseModel):
    note_type: AINoteType
    language: SupportedLanguage

    title: str | None = Field(
        default=None,
        min_length=1,
        max_length=255,
    )

    @field_validator("title")
    @classmethod
    def validate_title(cls, value):
        if value is not None:
            value = value.strip()

            if not value:
                raise ValueError("Title cannot be empty.")

        return value


class AINoteResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(
        min_length=1,
        max_length=255,
    )

    content: str = Field(min_length=1)

    note_type: AINoteType
    language: SupportedLanguage

    @field_validator("title", "content")
    @classmethod
    def validate_non_empty_text(
        cls,
        value: str,
        info: ValidationInfo,
    ):
        value = value.strip()

        if not value:
            raise ValueError(
                f"{info.field_name.capitalize()} cannot be empty."
            )

        return value
