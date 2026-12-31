from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field, StringConstraints
from sqlalchemy import func, select
from sqlalchemy.orm import aliased

from app.auth import CurrentUser
from app.database import Database
from app.models import Approval, CorrectionRequest, Membership, Shop, Suspension, User
from app.review import ReviewError, Reviews
from app.schemas import Input, PrivateShopView, ShopView


def require_admin(user: CurrentUser, db: Database) -> User:
    # Serialize sensitive actions with changes to the operator's role.
    if not user.is_admin or not db.scalar(
        select(User.is_admin).where(User.id == user.id).with_for_update(read=True)
    ):
        raise HTTPException(403, "Accès réservé aux administrateurs.")
    return user


Admin = Annotated[User, Depends(require_admin)]
router = APIRouter(prefix="/admin", dependencies=[Depends(require_admin)])


class ReviewItem(PrivateShopView):
    submission_id: UUID
    own: bool
    last_suspension_id: int | None


class Overview(BaseModel):
    accounts: int
    pending: int
    correction: int
    published: int
    suspended: int
    items: list[ReviewItem]


class ReasonInput(Input):
    reason: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)]


class SuspendInput(ReasonInput):
    last_suspension_id: int | None = Field(ge=1, le=9223372036854775807)


class RestoreInput(ReasonInput):
    last_suspension_id: int = Field(ge=1, le=9223372036854775807)


class HistoryItem(BaseModel):
    id: int
    reason: str
    suspended_at: datetime
    operator: str
    restored_at: datetime | None
    restored_by: str | None
    restore_reason: str | None


class Decision(Input):
    reference: str = Field(min_length=3, max_length=128)
    checks: list[str] = Field(max_length=5)


@router.get("/shops")
def overview(
    db: Database,
    operator: Admin,
    status: Literal["pending", "correction", "published", "suspended"] = "pending",
    offset: Annotated[int, Query(ge=0, le=2_000_000_000)] = 0,
    limit: Annotated[int, Query(ge=1, le=50)] = 12,
) -> Overview:
    accounts, pending, correction, published, suspended = db.execute(
        select(
            select(func.count()).select_from(User).scalar_subquery(),
            func.count().filter(Shop.status == "pending"),
            func.count().filter(Shop.status == "correction"),
            func.count().filter(Shop.status == "published"),
            func.count().filter(Shop.status == "suspended"),
        )
    ).one()
    own = (
        select(Membership)
        .where(
            Membership.organization_id == Shop.organization_id, Membership.user_id == operator.id
        )
        .exists()
    )
    last_id = (
        select(func.max(Suspension.id))
        .where(Suspension.submission_id == Shop.submission_id)
        .correlate(Shop)
        .scalar_subquery()
    )
    rows = db.execute(
        select(Shop, own.label("own"), CorrectionRequest.reason, Suspension.id, Suspension.reason)
        .outerjoin(Suspension, Suspension.id == last_id)
        .outerjoin(CorrectionRequest, CorrectionRequest.submission_id == Shop.submission_id)
        .where(Shop.status == status)
        .order_by(Shop.name, Shop.id)
        .offset(offset)
        .limit(limit)
    )
    return Overview(
        accounts=accounts,
        pending=pending,
        correction=correction,
        published=published,
        suspended=suspended,
        items=[
            ReviewItem(
                **ShopView.model_validate(shop).model_dump(),
                submission_id=shop.submission_id,
                own=is_member,
                correction_reason=reason,
                last_suspension_id=latest_id,
                suspension_reason=suspension_reason if shop.status == "suspended" else None,
            )
            for shop, is_member, reason, latest_id, suspension_reason in rows
        ],
    )


@router.post("/shops/{submission_id}/approve", status_code=204)
def approve(submission_id: UUID, form: Decision, operator: Admin, db: Database) -> None:
    try:
        Reviews(db).approve_for(submission_id, operator, form.reference, set(form.checks))
    except ReviewError as exc:
        raise HTTPException(409, str(exc)) from None


@router.post("/shops/{submission_id}/request-changes", status_code=204)
def request_changes(submission_id: UUID, form: ReasonInput, operator: Admin, db: Database) -> None:
    try:
        Reviews(db).request_changes(submission_id, operator, form.reason)
    except ReviewError as exc:
        raise HTTPException(409, str(exc)) from None


@router.post("/shops/{submission_id}/suspend", status_code=204)
def suspend(submission_id: UUID, form: SuspendInput, operator: Admin, db: Database) -> None:
    try:
        Reviews(db).suspend(submission_id, operator, form.reason, form.last_suspension_id)
    except ReviewError as exc:
        raise HTTPException(409, str(exc)) from None


@router.post("/shops/{submission_id}/restore", status_code=204)
def restore(submission_id: UUID, form: RestoreInput, operator: Admin, db: Database) -> None:
    try:
        Reviews(db).restore(submission_id, operator, form.reason, form.last_suspension_id)
    except ReviewError as exc:
        raise HTTPException(409, str(exc)) from None


@router.get("/shops/{submission_id}/suspensions")
def history(
    submission_id: UUID,
    operator: Admin,
    db: Database,
    before: Annotated[int | None, Query(ge=1, le=9223372036854775807)] = None,
) -> list[HistoryItem]:
    shop = db.scalar(
        select(Shop)
        .join(Approval, Approval.submission_id == Shop.submission_id)
        .where(Shop.submission_id == submission_id, Approval.shop_id == Shop.id)
    )
    if not shop:
        raise HTTPException(404, "Publication introuvable.")
    if db.get(Membership, (operator.id, shop.organization_id)):
        raise HTTPException(403, "Vous faites partie de ce commerce.")
    restorer = aliased(User)
    query = (
        select(
            Suspension.id,
            Suspension.reason,
            Suspension.suspended_at,
            User.name.label("operator"),
            Suspension.restored_at,
            restorer.name.label("restored_by"),
            Suspension.restore_reason,
        )
        .select_from(Suspension)
        .join(User, User.id == Suspension.operator_id)
        .outerjoin(restorer, restorer.id == Suspension.restored_by)
        .where(Suspension.submission_id == submission_id)
    )
    if before is not None:
        query = query.where(Suspension.id < before)
    return [
        HistoryItem.model_validate(row)
        for row in db.execute(query.order_by(Suspension.id.desc()).limit(10)).mappings()
    ]
