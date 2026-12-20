"""add knowledge reindex jobs table

Revision ID: e5a7c91f3b24
Revises: d4f1a8c2b903
Create Date: 2026-12-20 10:50:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "e5a7c91f3b24"
down_revision: Union[str, Sequence[str], None] = "d4f1a8c2b903"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Create knowledge_reindex_jobs table with one-active-job-per-user guard."""
    op.create_table(
        "knowledge_reindex_jobs",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column(
            "status",
            sa.String(length=20),
            nullable=False,
            server_default="pending",
        ),
        sa.Column(
            "force",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
        sa.Column("target_provider", sa.String(length=16), nullable=False),
        sa.Column("target_model", sa.String(length=128), nullable=False),
        sa.Column("target_profile_hash", sa.String(length=64), nullable=False),
        sa.Column(
            "total_items",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
        sa.Column(
            "processed_items",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
        sa.Column(
            "succeeded_items",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
        sa.Column(
            "failed_items",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
        sa.Column(
            "total_chunks",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
        sa.Column(
            "processed_chunks",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
        sa.Column("error_message", sa.String(length=500), nullable=True),
        sa.Column(
            "retry_count",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
        sa.Column("processing_started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("heartbeat_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "status IN ('pending', 'processing', 'completed', 'failed')",
            name="ck_knowledge_reindex_jobs_status",
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_knowledge_reindex_jobs_id"),
        "knowledge_reindex_jobs",
        ["id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_knowledge_reindex_jobs_user_id"),
        "knowledge_reindex_jobs",
        ["user_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_knowledge_reindex_jobs_status"),
        "knowledge_reindex_jobs",
        ["status"],
        unique=False,
    )
    op.create_index(
        "ix_knowledge_reindex_jobs_one_active_per_user",
        "knowledge_reindex_jobs",
        ["user_id"],
        unique=True,
        postgresql_where=sa.text("status IN ('pending', 'processing')"),
    )


def downgrade() -> None:
    """Drop knowledge_reindex_jobs table and indexes."""
    op.drop_index(
        "ix_knowledge_reindex_jobs_one_active_per_user",
        table_name="knowledge_reindex_jobs",
    )
    op.drop_index(
        op.f("ix_knowledge_reindex_jobs_status"),
        table_name="knowledge_reindex_jobs",
    )
    op.drop_index(
        op.f("ix_knowledge_reindex_jobs_user_id"),
        table_name="knowledge_reindex_jobs",
    )
    op.drop_index(
        op.f("ix_knowledge_reindex_jobs_id"),
        table_name="knowledge_reindex_jobs",
    )
    op.drop_table("knowledge_reindex_jobs")
