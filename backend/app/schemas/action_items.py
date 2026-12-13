
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, ConfigDict


class ActionItemRequest(BaseModel):
    text: str = Field(
        ...,
        min_length=1,
        max_length=15000,
        description="Note or transcript text.",
    )


class ExtractedActionItem(BaseModel):
    task: str = Field(..., min_length=1)
    assignee: str | None = None
    deadline: str | None = None
    priority: Literal["high", "medium", "low"] = "medium"
    source_quote: str | None = None


class ActionItemResponse(BaseModel):
    action_items: list[ExtractedActionItem] = Field(
        default_factory=list
    )
    total: int


class SavedContentActionItem(ExtractedActionItem):
    source_type: str
    note_id: int | None = None
    recording_id: int | None = None
    recording_title: str | None = None
    start_sec: float | None = None
    end_sec: float | None = None


class SavedContentActionItemResponse(BaseModel):
    action_items: list[SavedContentActionItem] = Field(
        default_factory=list
    )
    total: int


# Schema used when saving an extracted action item
class ActionItemCreate(ExtractedActionItem):
    note_id: int | None = None
    recording_id: int | None = None
    start_sec: float | None = None
    end_sec: float | None = None


# Schema used when changing action-item status
class ActionItemStatusUpdate(BaseModel):
    status: Literal["pending", "completed"]


# Schema returned when reading a saved action item
class ActionItemRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    task: str
    assignee: str | None
    deadline: str | None
    priority: Literal["high", "medium", "low"]
    status: Literal["pending", "completed"]
    source_quote: str | None
    note_id: int | None
    recording_id: int | None
    start_sec: float | None
    end_sec: float | None
    created_at: datetime
