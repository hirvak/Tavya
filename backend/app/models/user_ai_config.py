"""Per-user Bring Your Own Key (BYOK) Azure OpenAI configuration model."""

from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    String,
    Text,
    UniqueConstraint,
    false,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base

if TYPE_CHECKING:
    from app.models.user import User


class UserAIConfig(Base):
    __tablename__ = "user_ai_configs"

    __table_args__ = (
        CheckConstraint(
            "selected_provider IS NULL OR selected_provider IN ('default', 'custom')",
            name="ck_user_ai_configs_selected_provider",
        ),
        UniqueConstraint("user_id", name="uq_user_ai_configs_user_id"),
    )

    id: Mapped[int] = mapped_column(
        primary_key=True,
        index=True,
    )

    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
        index=True,
    )

    selected_provider: Mapped[str | None] = mapped_column(
        String(16),
        nullable=True,
    )

    use_custom_openai: Mapped[bool] = mapped_column(
        Boolean,
        nullable=False,
        default=False,
        server_default=false(),
    )

    azure_openai_endpoint: Mapped[str | None] = mapped_column(
        String(500),
        nullable=True,
    )

    encrypted_api_key: Mapped[str | None] = mapped_column(
        Text,
        nullable=True,
    )

    api_key_last4: Mapped[str | None] = mapped_column(
        String(8),
        nullable=True,
    )

    chat_deployment: Mapped[str | None] = mapped_column(
        String(128),
        nullable=True,
    )

    embedding_deployment: Mapped[str | None] = mapped_column(
        String(128),
        nullable=True,
    )

    last_tested_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    last_test_status: Mapped[str | None] = mapped_column(
        String(32),
        nullable=True,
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

    user: Mapped["User"] = relationship(
        back_populates="ai_config",
    )
