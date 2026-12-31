"""Shared review service and operator CLI."""

import argparse
import json
import os
import re
from collections.abc import Iterator
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import database_url
from app.database import connect
from app.models import Approval, CorrectionRequest, Membership, Shop, Suspension, User
from app.schemas import ShopView

CHECKS = ("sms", "identity", "business", "location", "payout")


class ReviewError(Exception):
    pass


class Reviews:
    def __init__(self, db: Session) -> None:
        self.db = db

    def pending(self) -> Iterator[dict]:
        shops = select(Shop).where(Shop.status == "pending").order_by(Shop.id)
        for shop in self.db.scalars(shops):
            yield {
                "submission_id": str(shop.submission_id),
                **ShopView.model_validate(shop).model_dump(mode="json"),
            }

    def approve(self, submission: UUID, email: str, reference: str, checks: set[str]) -> None:
        allowed = {s.strip().lower() for s in os.getenv("IVOIRE_OPERATOR_EMAILS", "").split(",")}
        email = email.strip().lower()
        if not email or email not in allowed:
            raise ReviewError("Opérateur non autorisé.")
        operator = self.db.scalar(select(User).where(User.email == email))
        if not operator:
            raise ReviewError("Compte opérateur introuvable.")
        self.approve_for(submission, operator, reference, checks)

    def _for_review(self, submission: UUID, operator: User, status: str) -> Shop:
        shop = self.db.scalar(
            select(Shop)
            .where(Shop.submission_id == submission, Shop.status == status)
            .with_for_update()
        )
        if not shop:
            raise ReviewError("Soumission introuvable, remplacée ou déjà traitée.")
        if self.db.get(Membership, (operator.id, shop.organization_id)):
            raise ReviewError("Un membre du commerce ne peut pas examiner sa propre vitrine.")
        return shop

    def _moderate(
        self, submission: UUID, operator: User, status: str, last_id: int | None
    ) -> tuple[Shop, Suspension | None]:
        shop = self._for_review(submission, operator, status)
        approval = self.db.get(Approval, submission)
        if shop.local_preview or not approval or approval.shop_id != shop.id:
            raise ReviewError("Seule une vitrine validée peut être suspendue ou remise en ligne.")
        latest = self.db.scalar(
            select(Suspension)
            .where(Suspension.submission_id == submission)
            .order_by(Suspension.id.desc())
            .limit(1)
        )
        if (latest.id if latest else None) != last_id:
            raise ReviewError("Une autre décision a été enregistrée. Actualisez la liste.")
        return shop, latest

    def suspend(self, submission: UUID, operator: User, reason: str, last_id: int | None) -> None:
        shop, latest = self._moderate(submission, operator, "published", last_id)
        if latest and latest.restored_at is None:
            raise ReviewError("Cette vitrine est déjà suspendue.")
        self.db.add(Suspension(submission_id=submission, operator_id=operator.id, reason=reason))
        shop.status = "suspended"
        self.db.commit()

    def restore(self, submission: UUID, operator: User, reason: str, last_id: int) -> None:
        shop, latest = self._moderate(submission, operator, "suspended", last_id)
        if not latest or latest.restored_at is not None:
            raise ReviewError("Cette suspension n’est plus active.")
        latest.restored_by = operator.id
        latest.restore_reason = reason
        latest.restored_at = func.clock_timestamp()
        shop.status = "published"
        self.db.commit()

    def request_changes(self, submission: UUID, operator: User, reason: str) -> None:
        shop = self._for_review(submission, operator, "pending")
        self.db.add(
            CorrectionRequest(
                submission_id=submission, shop_id=shop.id, operator_id=operator.id, reason=reason
            )
        )
        shop.status = "correction"
        self.db.commit()

    def approve_for(
        self, submission: UUID, operator: User, reference: str, checks: set[str]
    ) -> None:
        if checks != set(CHECKS):
            raise ReviewError("Tous les contrôles doivent être attestés, y compris le SMS externe.")
        if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._-]{2,127}", reference):
            raise ReviewError("Référence externe invalide.")
        shop = self._for_review(submission, operator, "pending")
        self.db.add(
            Approval(
                submission_id=submission,
                shop_id=shop.id,
                operator_id=operator.id,
                reference=reference,
                reviewed={
                    "checks": sorted(checks),
                    "shop": ShopView.model_validate(shop).model_dump(mode="json"),
                },
            )
        )
        shop.status = "published"
        try:
            self.db.commit()
        except IntegrityError:
            self.db.rollback()
            raise ReviewError("Cette référence ou soumission a déjà été traitée.") from None


def main() -> None:
    parser = argparse.ArgumentParser(description="Validation manuelle des vitrines.")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("pending", help="Lister les soumissions en attente.")
    approve = commands.add_parser("approve", help="Approuver après vérification externe.")
    approve.add_argument("submission", type=UUID)
    approve.add_argument("--operator", required=True)
    approve.add_argument(
        "--reference", required=True, help="Référence du dossier de contrôle externe"
    )
    for check in CHECKS:
        approve.add_argument(f"--verify-{check}", action="store_true", required=True)
    args = parser.parse_args()

    engine = connect(database_url())
    try:
        with Session(engine) as db:
            reviews = Reviews(db)
            if args.command == "pending":
                print(json.dumps(list(reviews.pending()), ensure_ascii=False, indent=2))
            else:
                checks = {name for name in CHECKS if getattr(args, f"verify_{name}")}
                reviews.approve(args.submission, args.operator, args.reference, checks)
                print("Vitrine publiée.")
    except ReviewError as exc:
        parser.error(str(exc))
    finally:
        engine.dispose()


if __name__ == "__main__":
    main()
