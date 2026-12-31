"""Assign platform rights to an existing account from the server only."""

import argparse
from uuid import UUID

from sqlalchemy import delete
from sqlalchemy.orm import Session

from app.config import database_url
from app.database import connect
from app.models import LoginSession, User


def set_admin(db: Session, user_id: UUID, enabled: bool) -> None:
    user = db.get(User, user_id, with_for_update=True)
    if user is None:
        raise ValueError("Compte introuvable.")
    if user.is_admin != enabled:
        user.is_admin = enabled
        db.execute(delete(LoginSession).where(LoginSession.user_id == user_id))
    db.commit()


def main() -> None:
    parser = argparse.ArgumentParser(description="Gérer les administrateurs de la plateforme.")
    parser.add_argument("action", choices=["grant", "revoke"])
    parser.add_argument("user_id", type=UUID)
    args = parser.parse_args()
    engine = connect(database_url())
    try:
        with Session(engine) as db:
            set_admin(db, args.user_id, args.action == "grant")
        print(f"{args.action} — {args.user_id}")
    except ValueError as exc:
        parser.error(str(exc))
    finally:
        engine.dispose()


if __name__ == "__main__":
    main()
