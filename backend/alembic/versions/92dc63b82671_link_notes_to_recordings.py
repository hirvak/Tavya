
"""link notes to recordings

Revision ID: 92dc63b82671
Revises: aefe6eefe24b
Create Date: 2026-12-05 22:45:48.928495
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '92dc63b82671'
down_revision: Union[str, Sequence[str], None] = 'aefe6eefe24b'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""

    op.add_column(
        'notes',
        sa.Column('recording_id', sa.Integer(), nullable=True),
    )

    op.create_index(
        'ix_notes_recording_id',
        'notes',
        ['recording_id'],
        unique=False,
    )

    op.create_foreign_key(
        'fk_notes_recording_id_recordings',
        'notes',
        'recordings',
        ['recording_id'],
        ['id'],
        ondelete='SET NULL',
    )


def downgrade() -> None:
    """Downgrade schema."""

    op.drop_constraint(
        'fk_notes_recording_id_recordings',
        'notes',
        type_='foreignkey',
    )

    op.drop_index(
        'ix_notes_recording_id',
        table_name='notes',
    )

    op.drop_column('notes', 'recording_id')
