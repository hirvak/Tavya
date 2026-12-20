
from datetime import datetime
from typing import Any, Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    model_validator,
    field_validator,
)

from app.schemas.tag import TagResponse


NoteContentType = Literal[
    "normal",
    "ai_notes",
    "ai_summary",
    "ai_rewrite",
    "ai_translation",
    "ai_questions",
    "ai_flashcards",
]


def validate_structured_note_payload(
    content_type: str,
    structured_content: dict[str, Any] | None,
) -> None:
    """Validate that structured_content matches the declared note content_type."""
    if content_type == "normal":
        if structured_content is not None:
            raise ValueError(
                "structured_content is not allowed when content_type is 'normal'."
            )
        return

    if not isinstance(structured_content, dict):
        raise ValueError(
            f"structured_content must be a JSON object for content_type '{content_type}'."
        )

    if content_type == "ai_notes":
        content = structured_content.get("content")
        if not isinstance(content, str) or not content.strip():
            raise ValueError("ai_notes structured_content requires non-empty 'content'.")
        return

    if content_type == "ai_summary":
        summary = structured_content.get("summary")
        if not isinstance(summary, str) or not summary.strip():
            raise ValueError("ai_summary structured_content requires non-empty 'summary'.")
        for list_field in ("key_points", "action_items"):
            val = structured_content.get(list_field, [])
            if not isinstance(val, list) or not all(isinstance(i, str) for i in val):
                raise ValueError(f"ai_summary '{list_field}' must be a list of strings.")
        return

    if content_type == "ai_rewrite":
        rewritten = structured_content.get("rewritten_text")
        if not isinstance(rewritten, str) or not rewritten.strip():
            raise ValueError("ai_rewrite structured_content requires 'rewritten_text'.")
        return

    if content_type == "ai_translation":
        translated = structured_content.get("translated_text")
        target = structured_content.get("target_language")
        if not isinstance(translated, str) or not translated.strip():
            raise ValueError("ai_translation structured_content requires 'translated_text'.")
        if not isinstance(target, str) or not target.strip():
            raise ValueError("ai_translation structured_content requires 'target_language'.")
        return

    if content_type == "ai_questions":
        questions = structured_content.get("questions")
        if not isinstance(questions, list) or not questions:
            raise ValueError("ai_questions structured_content requires non-empty 'questions' list.")
        for q in questions:
            if not isinstance(q, dict):
                raise ValueError("Each question in structured_content must be an object.")
            if (
                not isinstance(q.get("question"), str)
                or not q["question"].strip()
                or not isinstance(q.get("correct_answer"), str)
                or not q["correct_answer"].strip()
                or not isinstance(q.get("question_type"), str)
                or not q["question_type"].strip()
            ):
                raise ValueError(
                    "Each question requires non-empty 'question', 'question_type', and 'correct_answer'."
                )
        return

    if content_type == "ai_flashcards":
        cards = structured_content.get("flashcards")
        if not isinstance(cards, list) or not cards:
            raise ValueError("ai_flashcards structured_content requires non-empty 'flashcards' list.")
        for card in cards:
            if not isinstance(card, dict):
                raise ValueError("Each flashcard in structured_content must be an object.")
            if (
                not isinstance(card.get("front"), str)
                or not card["front"].strip()
                or not isinstance(card.get("back"), str)
                or not card["back"].strip()
            ):
                raise ValueError("Each flashcard requires non-empty 'front' and 'back'.")
        return


class NoteCreate(BaseModel):
    title: str = Field(min_length=1, max_length=255)
    content: str = ""
    recording_id: int | None = Field(default=None, gt=0)
    content_type: NoteContentType = "normal"
    structured_content: dict[str, Any] | None = None

    @model_validator(mode="after")
    def validate_structured_fields(self):
        validate_structured_note_payload(
            self.content_type,
            self.structured_content,
        )
        return self


class NoteUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=255)
    content: str | None = None
    is_favourite: bool | None = None
    content_type: NoteContentType | None = None
    structured_content: dict[str, Any] | None = None

    @model_validator(mode="after")
    def validate_partial_structured_fields(self):
        if self.content_type is not None:
            validate_structured_note_payload(
                self.content_type,
                self.structured_content,
            )
        return self


class NoteResponse(BaseModel):
    id: int
    user_id: int
    recording_id: int | None
    title: str
    content: str
    content_type: str = "normal"
    structured_content: dict[str, Any] | None = None
    is_favourite: bool
    indexing_status: str | None = None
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
