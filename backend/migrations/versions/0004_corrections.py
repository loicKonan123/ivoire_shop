"""Record private correction requests against individual shop submissions."""

import sqlalchemy as sa
from alembic import op

revision = "0004"
down_revision = "0003"


def upgrade() -> None:
    op.drop_constraint("shop_status", "shops", type_="check")
    op.create_check_constraint(
        "shop_status", "shops", "status IN ('draft', 'pending', 'correction', 'published')"
    )
    op.create_table(
        "correction_requests",
        sa.Column("submission_id", sa.Uuid(), primary_key=True),
        sa.Column("shop_id", sa.Uuid(), sa.ForeignKey("shops.id"), nullable=False),
        sa.Column("operator_id", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("reason", sa.String(1000), nullable=False),
        sa.Column(
            "requested_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint("length(trim(reason)) >= 1", name="correction_not_empty"),
    )
    op.create_index("ix_correction_requests_shop_id", "correction_requests", ["shop_id"])


def downgrade() -> None:
    op.execute("UPDATE shops SET status='draft', submission_id=NULL WHERE status='correction'")
    op.drop_table("correction_requests")
    op.drop_constraint("shop_status", "shops", type_="check")
    op.create_check_constraint(
        "shop_status", "shops", "status IN ('draft', 'pending', 'published')"
    )
