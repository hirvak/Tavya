"""Database model for immutable administrative RBAC audit logs."""

from datetime import datetime
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from app.models.user import User

from sqlalchemy import DateTime, ForeignKey, Index, String, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base


class AdminAuditLog(Base):
    __tablename__ = "admin_audit_logs"

    __table_args__ = (
        Index(
            "ix_admin_audit_logs_created_id_desc",
            "created_at",
            "id",
        ),
    )

    id: Mapped[int] = mapped_column(
        primary_key=True,
        index=True,
    )

    actor_user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )

    action: Mapped[str] = mapped_column(
        String(64),
        nullable=False,
        index=True,
    )

    target_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )

    previous_value: Mapped[str | None] = mapped_column(
        String(64),
        nullable=True,
    )

    new_value: Mapped[str | None] = mapped_column(
        String(64),
        nullable=True,
    )

    details: Mapped[dict | None] = mapped_column(
        JSONB,
        nullable=True,
        default=None,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
        index=True,
    )

    actor: Mapped["User"] = relationship(
        foreign_keys=[actor_user_id],
        lazy="joined",
    )

    target_user: Mapped["User | None"] = relationship(
        foreign_keys=[target_user_id],
        lazy="joined",
    )
