
from pydantic import BaseModel, Field
from typing import Literal
from pydantic import BaseModel, Field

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
