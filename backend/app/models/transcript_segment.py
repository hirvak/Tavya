from typing import TYPE_CHECKING

from sqlalchemy import (
    Float,
    String,
    Text,
    ForeignKey,
    CheckConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base

if TYPE_CHECKING:
    from app.models.transcription import Transcription
    from app.models.transcript_segment_translation import TranscriptSegmentTranslation


class TranscriptSegment(Base):
    __tablename__ = "transcript_segments"

    __table_args__ = (
        CheckConstraint(
            "start_sec >= 0",
            name="ck_segments_start_nonnegative",
        ),
        CheckConstraint(
            "end_sec >= start_sec",
            name="ck_segments_end_after_start",
        ),
    )

    id: Mapped[int] = mapped_column(
        primary_key=True,
        index=True,
    )

    transcription_id: Mapped[int] = mapped_column(
        ForeignKey("transcriptions.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    start_sec: Mapped[float] = mapped_column(
        Float,
        nullable=False,
    )

    end_sec: Mapped[float] = mapped_column(
        Float,
        nullable=False,
    )

    text: Mapped[str] = mapped_column(
        Text,
        nullable=False,
    )

    speaker_label: Mapped[str | None] = mapped_column(
        String(64),
        nullable=True,
    )

    transcription: Mapped["Transcription"] = relationship(
        back_populates="segments",
    )

    translations: Mapped[list["TranscriptSegmentTranslation"]] = relationship(
        back_populates="segment",
        cascade="all, delete-orphan",
    )