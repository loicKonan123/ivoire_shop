from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    String,
    UniqueConstraint,
    false,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    email: Mapped[str] = mapped_column(String(254), unique=True)
    name: Mapped[str] = mapped_column(String(100))
    is_admin: Mapped[bool] = mapped_column(server_default=false())
    password_hash: Mapped[str] = mapped_column(String(255))


class Organization(Base):
    __tablename__ = "organizations"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    name: Mapped[str] = mapped_column(String(100))


class Membership(Base):
    __tablename__ = "memberships"
    __table_args__ = (
        CheckConstraint("role IN ('owner', 'member')", name="membership_role"),
        # One personal organization per owner until explicit workspace selection is available.
        Index("one_owned_org", "user_id", unique=True, postgresql_where=text("role = 'owner'")),
    )

    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"), primary_key=True)
    organization_id: Mapped[UUID] = mapped_column(ForeignKey("organizations.id"), primary_key=True)
    role: Mapped[str] = mapped_column(String(16))


class LoginSession(Base):
    __tablename__ = "login_sessions"

    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"), index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)


class Shop(Base):
    __tablename__ = "shops"
    __table_args__ = (
        CheckConstraint(
            "status IN ('draft', 'pending', 'correction', 'published', 'suspended')",
            name="shop_status",
        ),
        CheckConstraint(
            "(status = 'draft') = (submission_id IS NULL)", name="shop_submission_state"
        ),
        CheckConstraint("NOT local_preview OR status = 'published'", name="preview_published"),
        Index("shop_directory", "status", "name", "id"),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    organization_id: Mapped[UUID] = mapped_column(ForeignKey("organizations.id"), index=True)
    name: Mapped[str] = mapped_column(String(100))
    city: Mapped[str] = mapped_column(String(80))
    category: Mapped[str] = mapped_column(String(32))
    description: Mapped[str] = mapped_column(String(1000))
    status: Mapped[str] = mapped_column(String(16), default="draft")
    local_preview: Mapped[bool] = mapped_column(server_default=false())
    submission_id: Mapped[UUID | None] = mapped_column(unique=True)


class CorrectionRequest(Base):
    __tablename__ = "correction_requests"
    __table_args__ = (CheckConstraint("length(trim(reason)) >= 1", name="correction_not_empty"),)

    submission_id: Mapped[UUID] = mapped_column(primary_key=True)
    shop_id: Mapped[UUID] = mapped_column(ForeignKey("shops.id"), index=True)
    operator_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    reason: Mapped[str] = mapped_column(String(1000))
    requested_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class Approval(Base):
    """Each entry records a manual approval of one immutable submitted version."""

    __tablename__ = "approvals"

    submission_id: Mapped[UUID] = mapped_column(primary_key=True)
    shop_id: Mapped[UUID] = mapped_column(ForeignKey("shops.id"), index=True)
    operator_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    reference: Mapped[str] = mapped_column(String(128), unique=True)
    reviewed: Mapped[dict] = mapped_column(JSONB)
    approved_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class Suspension(Base):
    __tablename__ = "suspensions"
    __table_args__ = (
        CheckConstraint("length(trim(reason)) > 0", name="suspension_reason"),
        CheckConstraint(
            "(restored_at IS NULL AND restored_by IS NULL AND restore_reason IS NULL) OR "
            "(restored_at IS NOT NULL AND restored_by IS NOT NULL AND restore_reason IS NOT NULL AND length(trim(restore_reason)) > 0)",
            name="restoration_complete",
        ),
        Index("suspension_history", "submission_id", "id"),
        Index(
            "active_suspension",
            "submission_id",
            unique=True,
            postgresql_where=text("restored_at IS NULL"),
        ),
    )
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    submission_id: Mapped[UUID] = mapped_column(ForeignKey("approvals.submission_id"))
    operator_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    reason: Mapped[str] = mapped_column(String(1000))
    suspended_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.clock_timestamp()
    )
    restored_by: Mapped[UUID | None] = mapped_column(ForeignKey("users.id"))
    restore_reason: Mapped[str | None] = mapped_column(String(1000))
    restored_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Conversation(Base):
    __tablename__ = "conversations"
    __table_args__ = (
        UniqueConstraint("shop_id", "customer_id", name="one_conversation_per_customer_shop"),
        Index("customer_inbox", "customer_id", "updated_at", "id"),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    shop_id: Mapped[UUID] = mapped_column(ForeignKey("shops.id"))
    customer_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    # Draft edits must never reveal the shop's unpublished name in a customer's inbox.
    published_name: Mapped[str] = mapped_column(String(100))
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.clock_timestamp()
    )


class Message(Base):
    __tablename__ = "messages"
    __table_args__ = (
        CheckConstraint("length(text) BETWEEN 1 AND 2000", name="message_length"),
        Index("message_history", "conversation_id", "id"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    conversation_id: Mapped[UUID] = mapped_column(ForeignKey("conversations.id"))
    author_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    text: Mapped[str] = mapped_column(String(2000))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
