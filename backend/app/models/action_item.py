
from datetime import datetime

from sqlalchemy import (
    String,
    Text,
    Float,
    DateTime,
    ForeignKey,
    CheckConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.db import Base


class ActionItem(Base):
    __tablename__ = "action_items"

    __table_args__ = (
        CheckConstraint(
            "priority IN ('high', 'medium', 'low')",
            name="ck_action_items_priority",
        ),
        CheckConstraint(
            "status IN ('pending', 'completed')",
            name="ck_action_items_status",
        ),
        CheckConstraint(
            """
            (note_id IS NOT NULL AND recording_id IS NULL)
            OR
            (note_id IS NULL AND recording_id IS NOT NULL)
            """,
            name="ck_action_items_single_source",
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

    task: Mapped[str] = mapped_column(
        Text,
        nullable=False,
    )

    assignee: Mapped[str | None] = mapped_column(
        String(255),
        nullable=True,
    )

    deadline: Mapped[str | None] = mapped_column(
        String(100),
        nullable=True,
    )

    priority: Mapped[str] = mapped_column(
        String(10),
        nullable=False,
        default="medium",
        server_default="medium",
    )

    status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default="pending",
        server_default="pending",
    )

    source_quote: Mapped[str | None] = mapped_column(
        Text,
        nullable=True,
    )

    note_id: Mapped[int | None] = mapped_column(
        ForeignKey("notes.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )

    recording_id: Mapped[int | None] = mapped_column(
        ForeignKey("recordings.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )

    start_sec: Mapped[float | None] = mapped_column(
        Float,
        nullable=True,
    )

    end_sec: Mapped[float | None] = mapped_column(
        Float,
        nullable=True,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    user: Mapped["User"] = relationship(
        back_populates="action_items",
    )