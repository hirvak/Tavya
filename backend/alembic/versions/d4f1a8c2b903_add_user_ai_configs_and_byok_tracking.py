"""add user ai configs and byok tracking

Revision ID: d4f1a8c2b903
Revises: c9e2a41d7f08
Create Date: 2026-12-20 09:35:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "d4f1a8c2b903"
down_revision: Union[str, Sequence[str], None] = "c9e2a41d7f08"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Create user_ai_configs table and add BYOK embedding/indexing tracking columns."""
    op.create_table(
        "user_ai_configs",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column(
            "use_custom_openai",
            sa.Boolean(),
            nullable=False,
            server_default=sa.false(),
        ),
        sa.Column("azure_openai_endpoint", sa.String(length=500), nullable=True),
        sa.Column("encrypted_api_key", sa.Text(), nullable=True),
        sa.Column("api_key_last4", sa.String(length=8), nullable=True),
        sa.Column("chat_deployment", sa.String(length=128), nullable=True),
        sa.Column("embedding_deployment", sa.String(length=128), nullable=True),
        sa.Column("last_tested_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_test_status", sa.String(length=32), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", name="uq_user_ai_configs_user_id"),
    )
    op.create_index(
        op.f("ix_user_ai_configs_id"),
        "user_ai_configs",
        ["id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_user_ai_configs_user_id"),
        "user_ai_configs",
        ["user_id"],
        unique=True,
    )

    op.add_column(
        "knowledge_chunks",
        sa.Column(
            "embedding_provider",
            sa.String(length=16),
            nullable=False,
            server_default="default",
        ),
    )
    op.add_column(
        "knowledge_chunks",
        sa.Column("embedding_model", sa.String(length=128), nullable=True),
    )
    op.add_column(
        "knowledge_chunks",
        sa.Column("embedding_profile_hash", sa.String(length=64), nullable=True),
    )
    op.create_index(
        op.f("ix_knowledge_chunks_embedding_provider"),
        "knowledge_chunks",
        ["embedding_provider"],
        unique=False,
    )
    op.create_index(
        op.f("ix_knowledge_chunks_embedding_profile_hash"),
        "knowledge_chunks",
        ["embedding_profile_hash"],
        unique=False,
    )

    op.add_column(
        "transcriptions",
        sa.Column("indexing_status", sa.String(length=20), nullable=True),
    )
    op.add_column(
        "transcriptions",
        sa.Column("indexing_error", sa.String(length=500), nullable=True),
    )
    op.add_column(
        "transcriptions",
        sa.Column(
            "indexing_attempts",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
    )
    op.add_column(
        "transcriptions",
        sa.Column("indexed_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index(
        op.f("ix_transcriptions_indexing_status"),
        "transcriptions",
        ["indexing_status"],
        unique=False,
    )


def downgrade() -> None:
    """Drop BYOK tracking columns and user_ai_configs table."""
    op.drop_index(
        op.f("ix_transcriptions_indexing_status"),
        table_name="transcriptions",
    )
    op.drop_column("transcriptions", "indexed_at")
    op.drop_column("transcriptions", "indexing_attempts")
    op.drop_column("transcriptions", "indexing_error")
    op.drop_column("transcriptions", "indexing_status")

    op.drop_index(
        op.f("ix_knowledge_chunks_embedding_profile_hash"),
        table_name="knowledge_chunks",
    )
    op.drop_index(
        op.f("ix_knowledge_chunks_embedding_provider"),
        table_name="knowledge_chunks",
    )
    op.drop_column("knowledge_chunks", "embedding_profile_hash")
    op.drop_column("knowledge_chunks", "embedding_model")
    op.drop_column("knowledge_chunks", "embedding_provider")

    op.drop_index(
        op.f("ix_user_ai_configs_user_id"),
        table_name="user_ai_configs",
    )
    op.drop_index(
        op.f("ix_user_ai_configs_id"),
        table_name="user_ai_configs",
    )
    op.drop_table("user_ai_configs")
