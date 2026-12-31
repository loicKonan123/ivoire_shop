"""Separate platform administration from membership and mark local previews."""

import sqlalchemy as sa
from alembic import op

revision = "0003"
down_revision = "0002"


def upgrade() -> None:
    op.add_column(
        "users", sa.Column("is_admin", sa.Boolean(), nullable=False, server_default=sa.false())
    )
    op.add_column(
        "shops", sa.Column("local_preview", sa.Boolean(), nullable=False, server_default=sa.false())
    )
    op.create_check_constraint(
        "preview_published", "shops", "NOT local_preview OR status = 'published'"
    )


def downgrade() -> None:
    op.execute("UPDATE shops SET local_preview = false, status = 'pending' WHERE local_preview")
    op.drop_constraint("preview_published", "shops")
    op.drop_column("shops", "local_preview")
    op.drop_column("users", "is_admin")
