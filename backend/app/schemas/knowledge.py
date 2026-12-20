
from pydantic import BaseModel, Field


class SemanticSearchItem(BaseModel):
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


class SemanticSearchResponse(BaseModel):
    query: str
    items: list[SemanticSearchItem] = Field(default_factory=list)
    total: int
    needs_reindex: bool = False
    outdated_chunks_count: int = 0
