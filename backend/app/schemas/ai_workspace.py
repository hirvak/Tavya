
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


WorkspaceTool = Literal[
    "notes",
    "summary",
    "rewrite",
    "translation",
    "questions",
    "flashcards",
]


class AIWorkspaceRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    tool: WorkspaceTool

    text: str = Field(
        min_length=1,
        max_length=20000,
    )

    language: Literal["en", "hi", "gu"] = "en"

    # AI Notes options
    note_type: Literal[
        "detailed",
        "meeting",
        "study",
    ] = "detailed"

    title: str | None = Field(
        default=None,
        min_length=1,
        max_length=255,
    )

    # Translation options
    source_language: Literal["en", "hi", "gu"] | None = None
    target_language: Literal["en", "hi", "gu"] | None = None

    # Rewriting options
    tone: Literal[
        "professional",
        "friendly",
        "formal",
        "concise",
    ] = "professional"

    # Question Generator options
    question_type: Literal[
        "mcq",
        "short_answer",
        "true_false",
        "mixed",
    ] = "mixed"

    difficulty: Literal[
        "easy",
        "medium",
        "hard",
    ] = "medium"

    question_count: int = Field(
        default=5,
        ge=1,
        le=20,
    )

    # Flashcard options
    flashcard_count: int = Field(
        default=10,
        ge=1,
        le=20,
    )

    @model_validator(mode="after")
    def validate_tool_options(self):
        self.text = self.text.strip()

        if not self.text:
            raise ValueError("Text cannot be empty.")

        if self.title is not None:
            self.title = self.title.strip()

            if not self.title:
                raise ValueError("Title cannot be empty.")

        if self.tool == "translation":
            if not self.target_language:
                raise ValueError(
                    "target_language is required for translation."
                )

            if (
                self.source_language is not None
                and self.source_language == self.target_language
            ):
                raise ValueError(
                    "Source and target languages must be different."
                )

        return self


class AIWorkspaceResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    tool: WorkspaceTool
    result: dict
    language: Literal["en", "hi", "gu"]
