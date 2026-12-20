
from pydantic import BaseModel, Field


class RAGRequest(BaseModel):
    question: str = Field(
        ...,
        min_length=1,
        max_length=2000,
        description="Question about the user's saved notes and recordings.",
    )

    limit: int = Field(
        default=5,
        ge=1,
        le=10,
        description="Maximum number of knowledge chunks to retrieve.",
    )


class RAGSource(BaseModel):
    chunk_id: int
    content: str
    source_type: str

    note_id: int | None = None
    recording_id: int | None = None
    recording_title: str | None = None

    start_sec: float | None = None
    end_sec: float | None = None

    similarity: float
    embedding_compatible: bool = True
    embedding_provider: str | None = None
    embedding_model: str | None = None


class RAGResponse(BaseModel):
    question: str
    answer: str
    sources: list[RAGSource] = Field(default_factory=list)
    total_sources: int
    needs_reindex: bool = False
    outdated_chunks_count: int = 0
