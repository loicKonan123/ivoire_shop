"""Track suspension and restoration of approved submissions."""

import sqlalchemy as sa
from alembic import op

revision = "0005"
down_revision = "0004"


def upgrade() -> None:
    op.drop_constraint("shop_status", "shops", type_="check")
    op.create_check_constraint(
        "shop_status",
        "shops",
        "status IN ('draft', 'pending', 'correction', 'published', 'suspended')",
    )
    op.create_table(
        "suspensions",
        sa.Column("id", sa.BigInteger(), primary_key=True),
        sa.Column(
            "submission_id", sa.Uuid(), sa.ForeignKey("approvals.submission_id"), nullable=False
        ),
        sa.Column("operator_id", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("reason", sa.String(1000), nullable=False),
        sa.Column(
            "suspended_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.clock_timestamp(),
            nullable=False,
        ),
        sa.Column("restored_by", sa.Uuid(), sa.ForeignKey("users.id")),
        sa.Column("restore_reason", sa.String(1000)),
        sa.Column("restored_at", sa.DateTime(timezone=True)),
        sa.CheckConstraint("length(trim(reason)) > 0", name="suspension_reason"),
        sa.CheckConstraint(
            "(restored_at IS NULL AND restored_by IS NULL AND restore_reason IS NULL) OR "
            "(restored_at IS NOT NULL AND restored_by IS NOT NULL AND restore_reason IS NOT NULL AND length(trim(restore_reason)) > 0)",
            name="restoration_complete",
        ),
    )
    op.create_index("suspension_history", "suspensions", ["submission_id", "id"])
    op.create_index(
        "active_suspension",
        "suspensions",
        ["submission_id"],
        unique=True,
        postgresql_where=sa.text("restored_at IS NULL"),
    )


def downgrade() -> None:
    # Refuse rollback while suspensions are active. Never republish a shop implicitly.
    op.drop_constraint("shop_status", "shops", type_="check")
    op.create_check_constraint(
        "shop_status", "shops", "status IN ('draft', 'pending', 'correction', 'published')"
    )
    op.drop_table("suspensions")
