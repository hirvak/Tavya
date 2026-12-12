
from datetime import datetime
from typing import Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    model_validator,
    field_validator,
)

from app.schemas.tag import TagResponse


class NoteCreate(BaseModel):
    title: str = Field(min_length=1, max_length=255)
    content: str = ""
    recording_id: int | None = Field(default=None, gt=0)


class NoteUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=255)
    content: str | None = None
    is_favourite: bool | None = None


class NoteResponse(BaseModel):
    id: int
    user_id: int
    recording_id: int | None
    title: str
    content: str
    is_favourite: bool
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)

    tags: list[TagResponse] = Field(default_factory=list)


class TranscriptNoteCreate(BaseModel):
    mode: Literal["full", "selected"]

    title: str | None = Field(
        default=None,
        min_length=1,
        max_length=255,
    )

    segment_ids: list[int] | None = Field(default=None, min_length=1)

    @field_validator("title")
    @classmethod
    def validate_title(cls, value):
        if value is not None:
            value = value.strip()

            if not value:
                raise ValueError("Title cannot be empty.")

        return value

    @model_validator(mode="after")
    def validate_mode(self):
        if self.mode == "selected" and not self.segment_ids:
            raise ValueError(
                "Select at least one transcript segment."
            )

        if self.mode == "full" and self.segment_ids is not None:
            raise ValueError(
                "Segment IDs are only allowed in selected mode."
            )

        if (
            self.segment_ids is not None
            and len(self.segment_ids) != len(set(self.segment_ids))
        ):
            raise ValueError("Duplicate segment IDs are not allowed.")

        return self
