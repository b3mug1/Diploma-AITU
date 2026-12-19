"""Let any institution name its buildings: widen lockers.block.

Revision ID: 0007
Revises: 0006
"""

import sqlalchemy as sa

from alembic import op

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None


def _resize(length):
    # A new column, a copy and a rename: recreating the lockers table is impossible on SQLite
    # while assignments and repairs refer to it.
    op.add_column("lockers", sa.Column("block_new", sa.String(length=length), nullable=True))
    op.execute("UPDATE lockers SET block_new = block")
    op.drop_column("lockers", "block")
    op.alter_column("lockers", "block_new", new_column_name="block")


def upgrade():
    _resize(64)


def downgrade():
    # Fails on PostgreSQL while a building name is longer than two characters; nothing is cut off.
    _resize(2)
