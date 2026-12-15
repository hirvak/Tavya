"""add transcript segment translations table

Revision ID: f3a8b91c4d02
Revises: e7e32ead7635
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "f3a8b91c4d02"
down_revision: Union[str, Sequence[str], None] = "e7e32ead7635"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Create transcript_segment_translations table without touching existing data."""
    op.create_table(
        "transcript_segment_translations",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("segment_id", sa.Integer(), nullable=False),
        sa.Column("target_language", sa.String(length=10), nullable=False),
        sa.Column("source_language", sa.String(length=10), nullable=True),
        sa.Column("translated_text", sa.Text(), nullable=False),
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
        sa.CheckConstraint(
            "target_language IN ('en', 'hi', 'gu')",
            name="ck_segment_translation_target_language",
        ),
        sa.ForeignKeyConstraint(
            ["segment_id"],
            ["transcript_segments.id"],
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "segment_id",
            "target_language",
            name="uq_segment_translation_segment_target_lang",
        ),
    )
    op.create_index(
        op.f("ix_transcript_segment_translations_id"),
        "transcript_segment_translations",
        ["id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_transcript_segment_translations_segment_id"),
        "transcript_segment_translations",
        ["segment_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_transcript_segment_translations_target_language"),
        "transcript_segment_translations",
        ["target_language"],
        unique=False,
    )


def downgrade() -> None:
    """Drop transcript_segment_translations table."""
    op.drop_index(
        op.f("ix_transcript_segment_translations_target_language"),
        table_name="transcript_segment_translations",
    )
    op.drop_index(
        op.f("ix_transcript_segment_translations_segment_id"),
        table_name="transcript_segment_translations",
    )
    op.drop_index(
        op.f("ix_transcript_segment_translations_id"),
        table_name="transcript_segment_translations",
    )
    op.drop_table("transcript_segment_translations")
