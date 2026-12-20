"""add rate limit buckets and async indexing fields

Revision ID: a8d1e4f9b210
Revises: f6b8d30a1c42
Create Date: 2026-12-20 16:10:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "a8d1e4f9b210"
down_revision: Union[str, Sequence[str], None] = "f6b8d30a1c42"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Create shared rate-limit storage and add async note/transcript indexing lease columns."""
    op.create_table(
        "rate_limit_buckets",
        sa.Column("bucket_key", sa.String(length=255), nullable=False),
        sa.Column("request_count", sa.Integer(), server_default="1", nullable=False),
        sa.Column("window_reset_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("bucket_key"),
    )
    op.create_index(
        op.f("ix_rate_limit_buckets_window_reset_at"),
        "rate_limit_buckets",
        ["window_reset_at"],
        unique=False,
    )

    op.add_column(
        "notes",
        sa.Column("indexing_status", sa.String(length=20), nullable=True),
    )
    op.add_column(
        "notes",
        sa.Column("indexing_error", sa.String(length=500), nullable=True),
    )
    op.add_column(
        "notes",
        sa.Column(
            "indexing_attempts",
            sa.Integer(),
            server_default="0",
            nullable=False,
        ),
    )
    op.add_column(
        "notes",
        sa.Column("indexing_started_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "notes",
        sa.Column("indexed_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index(
        op.f("ix_notes_indexing_status"),
        "notes",
        ["indexing_status"],
        unique=False,
    )

    op.add_column(
        "transcriptions",
        sa.Column("indexing_started_at", sa.DateTime(timezone=True), nullable=True),
    )


def downgrade() -> None:
    """Remove async indexing lease columns and shared rate-limit storage."""
    op.drop_column("transcriptions", "indexing_started_at")

    op.drop_index(op.f("ix_notes_indexing_status"), table_name="notes")
    op.drop_column("notes", "indexed_at")
    op.drop_column("notes", "indexing_started_at")
    op.drop_column("notes", "indexing_attempts")
    op.drop_column("notes", "indexing_error")
    op.drop_column("notes", "indexing_status")

    op.drop_index(
        op.f("ix_rate_limit_buckets_window_reset_at"),
        table_name="rate_limit_buckets",
    )
    op.drop_table("rate_limit_buckets")
