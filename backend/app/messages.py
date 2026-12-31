from datetime import UTC, datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, StringConstraints
from redis import Redis
from sqlalchemy import Row, Select, func, or_, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from app.auth import CurrentUser
from app.database import Database
from app.models import Conversation, Membership, Message, Shop, User
from app.rate_limits import count_attempt
from app.schemas import Input

router = APIRouter()
Limit = Annotated[int, Query(ge=1, le=100)]
ThreadDetails = tuple[Conversation, Shop, str]


class MessageInput(Input):
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]


class ThreadView(BaseModel):
    id: UUID
    shop_name: str
    other_name: str
    as_owner: bool
    can_send: bool
    updated_at: datetime


class MessageView(BaseModel):
    id: int
    text: str
    mine: bool
    created_at: datetime


class Inbox(BaseModel):
    items: list[ThreadView]
    total: int


class History(BaseModel):
    thread: ThreadView
    items: list[MessageView]
    has_more: bool


class Messaging:
    def __init__(self, db: Database, user: CurrentUser, request: Request) -> None:
        self.db: Session = db
        self.user_id = user.id
        self.user_name = user.name
        self.redis: Redis = request.app.state.redis
        self.owned_org = db.scalar(
            select(Membership.organization_id)
            .where(Membership.user_id == self.user_id, Membership.role == "owner")
            .with_for_update(read=True)
        )

    def _threads(self) -> Select[ThreadDetails]:
        access = Conversation.customer_id == self.user_id
        if self.owned_org:
            access = or_(access, Shop.organization_id == self.owned_org)
        return (
            select(Conversation, Shop, User.name)
            .join(Shop, Shop.id == Conversation.shop_id)
            .join(User, User.id == Conversation.customer_id)
            .where(access)
        )

    def _find(self, thread_id: UUID, *, writing: bool = False) -> Row[ThreadDetails]:
        query = self._threads().where(Conversation.id == thread_id)
        if writing:
            # A simultaneous edit may unpublish the shop. Check its state under a shared lock.
            query = query.with_for_update(read=True, of=Shop)
        row = self.db.execute(query).one_or_none()
        if not row:
            raise HTTPException(404, "Conversation introuvable.")
        return row

    def _thread_view(self, thread: Conversation, shop: Shop, customer_name: str) -> ThreadView:
        owner = shop.organization_id == self.owned_org
        published = shop.status == "published"
        name = shop.name if published else thread.published_name
        return ThreadView(
            id=thread.id,
            shop_name=name,
            other_name=customer_name if owner else name,
            as_owner=owner,
            can_send=published and not (owner and thread.customer_id == self.user_id),
            updated_at=thread.updated_at.astimezone(UTC),
        )

    def _message_view(self, message: Message) -> MessageView:
        return MessageView(
            id=message.id,
            text=message.text,
            mine=message.author_id == self.user_id,
            created_at=message.created_at.astimezone(UTC),
        )

    def inbox(self, offset: int, limit: int) -> Inbox:
        query = self._threads()
        total = self.db.scalar(select(func.count()).select_from(query.subquery()))
        rows = self.db.execute(
            query.order_by(Conversation.updated_at.desc(), Conversation.id.desc())
            .offset(offset)
            .limit(limit)
        )
        return Inbox(items=[self._thread_view(*row) for row in rows], total=total)

    def history(self, thread_id: UUID, before: int | None, limit: int) -> History:
        thread = self._thread_view(*self._find(thread_id))
        query = select(Message).where(Message.conversation_id == thread.id)
        if before is not None:
            query = query.where(Message.id < before)
        rows = self.db.scalars(query.order_by(Message.id.desc()).limit(limit + 1)).all()
        return History(
            thread=thread,
            items=[self._message_view(row) for row in reversed(rows[:limit])],
            has_more=len(rows) > limit,
        )

    def _append(self, shop: Shop, customer_id: UUID, text: str) -> tuple[Conversation, Message]:
        if shop.organization_id == self.owned_org and customer_id == self.user_id:
            raise HTTPException(403, "Vous ne pouvez pas écrire à votre propre vitrine.")
        count_attempt(self.redis, f"ivoire:messages:{self.user_id}", 30, 60)
        # Atomic upsert serializes posts to the same pair, including concurrent first contacts.
        query = (
            insert(Conversation)
            .values(shop_id=shop.id, customer_id=customer_id, published_name=shop.name)
            .on_conflict_do_update(
                constraint="one_conversation_per_customer_shop",
                set_={"updated_at": func.clock_timestamp(), "published_name": shop.name},
            )
            .returning(Conversation)
            .execution_options(populate_existing=True)
        )
        thread = self.db.scalars(query).one()
        message = Message(
            conversation_id=thread.id,
            author_id=self.user_id,
            text=text,
            created_at=thread.updated_at,
        )
        self.db.add(message)
        self.db.commit()
        return thread, message

    def contact(self, shop_id: UUID, text: str) -> ThreadView:
        shop = self.db.scalar(
            select(Shop)
            .where(Shop.id == shop_id, Shop.status == "published")
            .with_for_update(read=True)
        )
        if not shop:
            raise HTTPException(404, "Vitrine introuvable.")
        thread, _ = self._append(shop, self.user_id, text)
        return self._thread_view(thread, shop, self.user_name)

    def reply(self, thread_id: UUID, text: str) -> MessageView:
        thread, shop, _ = self._find(thread_id, writing=True)
        if shop.status != "published":
            raise HTTPException(
                409, "Cette vitrine n’est plus publiée. La conversation est en lecture seule."
            )
        _, message = self._append(shop, thread.customer_id, text)
        return self._message_view(message)


Service = Annotated[Messaging, Depends(Messaging)]


@router.get("/threads")
def inbox(
    service: Service, offset: Annotated[int, Query(ge=0, le=1_000_000)] = 0, limit: Limit = 25
) -> Inbox:
    return service.inbox(offset, limit)


@router.post("/shops/{shop_id}/messages", status_code=201)
def contact(shop_id: UUID, form: MessageInput, service: Service) -> ThreadView:
    return service.contact(shop_id, form.text)


@router.get("/threads/{thread_id}/messages")
def history(
    thread_id: UUID,
    service: Service,
    before: Annotated[int | None, Query(ge=1, le=2**63 - 1)] = None,
    limit: Limit = 50,
) -> History:
    return service.history(thread_id, before, limit)


@router.post("/threads/{thread_id}/messages", status_code=201)
def reply(thread_id: UUID, form: MessageInput, service: Service) -> MessageView:
    return service.reply(thread_id, form.text)
