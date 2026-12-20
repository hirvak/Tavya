"""add ai provider selection state to user_ai_configs

Revision ID: f6b8d30a1c42
Revises: e5a7c91f3b24
Create Date: 2026-12-20 15:05:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "f6b8d30a1c42"
down_revision: Union[str, Sequence[str], None] = "e5a7c91f3b24"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add explicit selected_provider column and preserve existing configured rows."""
    op.add_column(
        "user_ai_configs",
        sa.Column("selected_provider", sa.String(length=16), nullable=True),
    )
    op.create_check_constraint(
        "ck_user_ai_configs_selected_provider",
        "user_ai_configs",
        "selected_provider IS NULL OR selected_provider IN ('default', 'custom')",
    )

    # Preserve existing rows created prior to explicit provider selection:
    # rows with use_custom_openai=true map to 'custom'; existing rows with false map to 'default'.
    op.execute(
        """
        UPDATE user_ai_configs
        SET selected_provider = CASE
            WHEN use_custom_openai THEN 'custom'
            ELSE 'default'
        END
        WHERE selected_provider IS NULL
        """
    )


def downgrade() -> None:
    """Remove selected_provider column and constraint from user_ai_configs."""
    op.drop_constraint(
        "ck_user_ai_configs_selected_provider",
        "user_ai_configs",
        type_="check",
    )
    op.drop_column("user_ai_configs", "selected_provider")
