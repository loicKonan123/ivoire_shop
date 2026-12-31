from typing import Annotated
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.auth import CurrentUser
from app.database import Database
from app.models import CorrectionRequest, Membership, Shop, Suspension
from app.schemas import Category, Directory, PrivateShopView, ShopInput, ShopView

router = APIRouter()


class ShopService:
    def __init__(self, db: Database, user: CurrentUser) -> None:
        self.db: Session = db
        owner = db.scalar(
            select(Membership)
            .where(Membership.user_id == user.id, Membership.role == "owner")
            .with_for_update(read=True)
        )
        if not owner:
            raise HTTPException(403, "Accès réservé au propriétaire de l’organisation.")
        self.organization_id = owner.organization_id

    def _owned(self):
        return select(Shop).where(Shop.organization_id == self.organization_id)

    def _for_update(self, shop_id: UUID) -> Shop:
        shop = self.db.scalar(self._owned().where(Shop.id == shop_id).with_for_update())
        if not shop:
            raise HTTPException(404, "Vitrine introuvable.")
        return shop

    def all(self) -> list[PrivateShopView]:
        rows = self.db.execute(
            self._owned()
            .add_columns(CorrectionRequest.reason, Suspension.reason)
            .outerjoin(
                Suspension,
                (Suspension.submission_id == Shop.submission_id) & Suspension.restored_at.is_(None),
            )
            .outerjoin(CorrectionRequest, CorrectionRequest.submission_id == Shop.submission_id)
            .order_by(Shop.name, Shop.id)
        )
        return [
            PrivateShopView(
                **ShopView.model_validate(shop).model_dump(),
                correction_reason=reason,
                suspension_reason=suspension,
            )
            for shop, reason, suspension in rows
        ]

    def create(self, form: ShopInput) -> Shop:
        shop = Shop(organization_id=self.organization_id, **form.model_dump())
        self.db.add(shop)
        self.db.commit()
        return shop

    def edit(self, shop_id: UUID, form: ShopInput) -> Shop:
        shop = self._for_update(shop_id)
        if shop.status == "suspended":
            raise HTTPException(409, "Une vitrine suspendue ne peut pas être modifiée.")
        if shop.status == "correction" and all(
            getattr(shop, key) == value for key, value in form.model_dump().items()
        ):
            raise HTTPException(409, "Modifiez la vitrine avant de la renvoyer.")
        shop.name = form.name
        shop.city = form.city
        shop.category = form.category
        shop.description = form.description
        # A later approval must never cover changes made after submission.
        shop.local_preview = False
        shop.status = "draft"
        shop.submission_id = None
        self.db.commit()
        return shop

    def submit(self, shop_id: UUID) -> Shop:
        shop = self._for_update(shop_id)
        if shop.status != "draft":
            raise HTTPException(409, "Seule une vitrine en brouillon peut être soumise.")
        shop.status = "pending"
        shop.submission_id = uuid4()
        self.db.commit()
        return shop


OwnerShops = Annotated[ShopService, Depends(ShopService)]


@router.get("/me/shops", response_model=list[PrivateShopView], response_model_exclude_none=True)
def mine(service: OwnerShops) -> list[PrivateShopView]:
    return service.all()


@router.post("/me/shops", response_model=ShopView, status_code=201)
def create(form: ShopInput, service: OwnerShops) -> Shop:
    return service.create(form)


@router.put("/me/shops/{shop_id}", response_model=ShopView)
def edit(shop_id: UUID, form: ShopInput, service: OwnerShops) -> Shop:
    return service.edit(shop_id, form)


@router.post("/me/shops/{shop_id}/submit", response_model=ShopView)
def submit(shop_id: UUID, service: OwnerShops) -> Shop:
    return service.submit(shop_id)


@router.get("/shops")
def directory(
    db: Database,
    q: Annotated[str, Query(max_length=100, pattern=r"^[^\x00]*$")] = "",
    city: Annotated[str, Query(max_length=80, pattern=r"^[^\x00]*$")] = "",
    category: Category | None = None,
    offset: Annotated[int, Query(ge=0, le=1_000_000)] = 0,
    limit: Annotated[int, Query(ge=1, le=100)] = 24,
) -> Directory:
    filters = [Shop.status == "published"]
    if q.strip():
        filters.append(
            or_(
                Shop.name.icontains(q.strip(), autoescape=True),
                Shop.description.icontains(q.strip(), autoescape=True),
            )
        )
    if city.strip():
        filters.append(func.lower(Shop.city) == func.lower(city.strip()))
    if category:
        filters.append(Shop.category == category)
    total = db.scalar(select(func.count()).select_from(Shop).where(*filters))
    shops = db.scalars(
        select(Shop).where(*filters).order_by(Shop.name, Shop.id).offset(offset).limit(limit)
    )
    return Directory(total=total, items=[ShopView.model_validate(shop) for shop in shops])
