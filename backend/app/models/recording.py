from datetime import datetime
from typing import TYPE_CHECKING
if TYPE_CHECKING:
    from app.models.user import User
    from app.models.transcription import Transcription
    from app.models.note import Note
from sqlalchemy import (
    String,
    Float,
    DateTime,
    ForeignKey,
    CheckConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base


class Recording(Base):
    __tablename__ = "recordings"

    __table_args__ = (
        CheckConstraint(
            "duration >= 0",
            name="ck_recordings_duration_nonnegative",
        ),
        CheckConstraint(
            "source IN ('uploaded', 'recorded', 'tts')",
            name="ck_recordings_source",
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

    title: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
    )

    file_path: Mapped[str] = mapped_column(
        String(1024),
        nullable=False,
    )

    duration: Mapped[float] = mapped_column(
        Float,
        nullable=False,
    )

    source: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default="uploaded",
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
    )

    user: Mapped["User"] = relationship(
        back_populates="recordings",
    )

    transcription: Mapped["Transcription | None"] = relationship(
        back_populates="recording",
        cascade="all, delete-orphan",
        uselist=False,
    )

    notes: Mapped[list["Note"]] = relationship(
        back_populates="recording",
    )