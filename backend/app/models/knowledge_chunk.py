
from datetime import datetime

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column
from pgvector.sqlalchemy import Vector

from app.db import Base


class KnowledgeChunk(Base):
    __tablename__ = "knowledge_chunks"

    __table_args__ = (
        CheckConstraint(
            """
            (
                note_id IS NOT NULL
                AND transcript_segment_id IS NULL
            )
            OR
            (
                note_id IS NULL
                AND transcript_segment_id IS NOT NULL
            )
            """,
            name="ck_knowledge_chunks_single_source",
        ),
        UniqueConstraint(
            "note_id",
            "chunk_index",
            name="uq_knowledge_chunks_note_index",
        ),
        UniqueConstraint(
            "transcript_segment_id",
            "chunk_index",
            name="uq_knowledge_chunks_segment_index",
        ),
    )

    id: Mapped[int] = mapped_column(
        primary_key=True,
        index=True,
    )

    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    note_id: Mapped[int | None] = mapped_column(
        ForeignKey("notes.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )

    transcript_segment_id: Mapped[int | None] = mapped_column(
        ForeignKey("transcript_segments.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )

    chunk_index: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
    )

    content: Mapped[str] = mapped_column(
        Text,
        nullable=False,
    )

    embedding: Mapped[list[float]] = mapped_column(
        Vector(3072),
        nullable=False,
    )

    embedding_provider: Mapped[str] = mapped_column(
        String(16),
        nullable=False,
        default="default",
        server_default="default",
        index=True,
    )

    embedding_model: Mapped[str | None] = mapped_column(
        String(128),
        nullable=True,
    )

    embedding_profile_hash: Mapped[str | None] = mapped_column(
        String(64),
        nullable=True,
        index=True,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )
