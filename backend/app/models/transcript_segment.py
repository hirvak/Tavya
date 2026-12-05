from typing import TYPE_CHECKING

from sqlalchemy import (
    Float,
    Text,
    ForeignKey,
    CheckConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base

if TYPE_CHECKING:
    from app.models.transcription import Transcription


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

    transcription: Mapped["Transcription"] = relationship(
        back_populates="segments",
    )