
"""add transcription chunk checkpoints

Revision ID: e7e32ead7635
Revises: 6e04918be66b
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "e7e32ead7635"
down_revision: Union[str, Sequence[str], None] = "6e04918be66b"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "transcriptions",
        sa.Column(
            "total_chunks",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
    )

    op.add_column(
        "transcriptions",
        sa.Column(
            "completed_chunks",
            sa.Integer(),
            nullable=False,
            server_default="0",
        ),
    )

    op.add_column(
        "transcriptions",
        sa.Column(
            "last_completed_chunk",
            sa.Integer(),
            nullable=True,
        ),
    )

    op.add_column(
        "transcriptions",
        sa.Column(
            "heartbeat_at",
            sa.DateTime(timezone=True),
            nullable=True,
        ),
    )


def downgrade() -> None:
    op.drop_column("transcriptions", "heartbeat_at")
    op.drop_column("transcriptions", "last_completed_chunk")
    op.drop_column("transcriptions", "completed_chunks")
    op.drop_column("transcriptions", "total_chunks")
