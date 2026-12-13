"""add structured content fields to notes

Revision ID: c4e8b7a91d20
Revises: 1543cf30e0be
Create Date: 2026-12-13 12:00:00.000000
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = "c4e8b7a91d20"
down_revision: Union[str, Sequence[str], None] = "1543cf30e0be"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add backward-compatible structured AI note columns."""
    op.add_column(
        "notes",
        sa.Column(
            "content_type",
            sa.String(length=32),
            server_default="normal",
            nullable=False,
        ),
    )
    op.add_column(
        "notes",
        sa.Column(
            "structured_content",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=True,
        ),
    )


def downgrade() -> None:
    """Remove structured AI note columns."""
    op.drop_column("notes", "structured_content")
    op.drop_column("notes", "content_type")
