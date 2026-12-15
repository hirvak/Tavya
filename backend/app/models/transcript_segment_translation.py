from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base

if TYPE_CHECKING:
    from app.models.transcript_segment import TranscriptSegment


class TranscriptSegmentTranslation(Base):
    __tablename__ = "transcript_segment_translations"

    __table_args__ = (
        UniqueConstraint(
            "segment_id",
            "target_language",
            name="uq_segment_translation_segment_target_lang",
        ),
        CheckConstraint(
            "target_language IN ('en', 'hi', 'gu')",
            name="ck_segment_translation_target_language",
        ),
    )

    id: Mapped[int] = mapped_column(
        primary_key=True,
        index=True,
    )

    segment_id: Mapped[int] = mapped_column(
        ForeignKey("transcript_segments.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    target_language: Mapped[str] = mapped_column(
        String(10),
        nullable=False,
        index=True,
    )

    source_language: Mapped[str | None] = mapped_column(
        String(10),
        nullable=True,
    )

    translated_text: Mapped[str] = mapped_column(
        Text,
        nullable=False,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    segment: Mapped["TranscriptSegment"] = relationship(
        back_populates="translations",
    )
