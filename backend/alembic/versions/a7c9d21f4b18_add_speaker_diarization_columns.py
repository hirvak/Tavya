"""add speaker diarization columns

Revision ID: a7c9d21f4b18
Revises: f3a8b91c4d02
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "a7c9d21f4b18"
down_revision: Union[str, Sequence[str], None] = "f3a8b91c4d02"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add opt-in diarization flag and nullable segment speaker_label."""
    op.add_column(
        "transcriptions",
        sa.Column(
            "enable_diarization",
            sa.Boolean(),
            nullable=False,
            server_default=sa.text("false"),
        ),
    )
    op.add_column(
        "transcript_segments",
        sa.Column(
            "speaker_label",
            sa.String(length=64),
            nullable=True,
        ),
    )


def downgrade() -> None:
    """Remove speaker diarization columns."""
    op.drop_column("transcript_segments", "speaker_label")
    op.drop_column("transcriptions", "enable_diarization")
