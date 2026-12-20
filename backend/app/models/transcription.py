
from datetime import datetime

from sqlalchemy import (
    Boolean,
    String,
    Integer,
    Text,
    DateTime,
    ForeignKey,
    Float,
    false,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base


class Transcription(Base):
    __tablename__ = "transcriptions"

    id: Mapped[int] = mapped_column(
        primary_key=True,
        index=True,
    )

    recording_id: Mapped[int] = mapped_column(
        ForeignKey("recordings.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
        index=True,
    )

    requested_language: Mapped[str | None] = mapped_column(
        String(10),
        nullable=True,
    )

    enable_diarization: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
        server_default=false(),
    )

    language: Mapped[str | None] = mapped_column(
        String(10),
        nullable=True,
    )

    status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default="pending",
    )

    error_message: Mapped[str | None] = mapped_column(
        Text,
        nullable=True,
    )

    retry_count: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
    )


    total_chunks: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default="0",
    )

    completed_chunks: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default="0",
    )

    last_completed_chunk: Mapped[int | None] = mapped_column(
        Integer,
        nullable=True,
    )

    heartbeat_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    full_text: Mapped[str | None] = mapped_column(
        Text,
        nullable=True,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    processing_started_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    completed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    indexing_status: Mapped[str | None] = mapped_column(
        String(20),
        nullable=True,
        index=True,
    )

    indexing_error: Mapped[str | None] = mapped_column(
        String(500),
        nullable=True,
    )

    indexing_attempts: Mapped[int] = mapped_column(
        Integer,
        nullable=False,
        default=0,
        server_default="0",
    )

    indexing_started_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    indexed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    recording: Mapped["Recording"] = relationship(
        back_populates="transcription",
    )

    segments: Mapped[list["TranscriptSegment"]] = relationship(
        back_populates="transcription",
        cascade="all, delete-orphan",
        order_by="TranscriptSegment.start_sec",
    )
