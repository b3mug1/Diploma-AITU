"""Store the data that orders students for locker allocation.

Revision ID: 0008
Revises: 0007
"""

import sqlalchemy as sa

from alembic import op

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None


def upgrade():
    # Plain added columns: existing students keep their rows and fall into the general group.
    op.add_column("students", sa.Column("benefit_category", sa.String(length=32), nullable=True))
    op.add_column("students", sa.Column("gpa", sa.Float(), nullable=True))
    op.add_column(
        "students",
        sa.Column("is_activist", sa.Boolean(), nullable=False, server_default=sa.false()),
    )


def downgrade():
    op.drop_column("students", "is_activist")
    op.drop_column("students", "gpa")
    op.drop_column("students", "benefit_category")
