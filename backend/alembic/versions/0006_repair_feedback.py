"""Add student feedback on finished repairs.

Revision ID: 0006
Revises: 0005
"""

import sqlalchemy as sa

from alembic import op

revision = "0006"
down_revision = "0005"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "repair_requests", sa.Column("confirmed_at", sa.DateTime(timezone=True), nullable=True)
    )
    op.add_column(
        "repair_requests", sa.Column("reopen_comment", sa.String(length=1000), nullable=True)
    )


def downgrade():
    op.drop_column("repair_requests", "reopen_comment")
    op.drop_column("repair_requests", "confirmed_at")
