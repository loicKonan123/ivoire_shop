import secrets
from datetime import UTC, datetime, timedelta
from hashlib import sha256
from threading import BoundedSemaphore
from typing import Annotated

from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from redis import Redis
from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import Settings
from app.database import Database
from app.models import LoginSession, Membership, Organization, User
from app.rate_limits import count_attempt
from app.schemas import Credentials, Profile, Registration

router = APIRouter(prefix="/auth")
SESSION_DURATION = timedelta(days=7)


def digest(value: str) -> str:
    return sha256(value.encode()).hexdigest()


class Passwords:
    def __init__(self) -> None:
        self.hasher = PasswordHasher()
        # Bound memory consumption when several users authenticate at the same time.
        self.slots = BoundedSemaphore(4)
        self.dummy = self.hasher.hash(secrets.token_urlsafe(32))

    def hash(self, password: str) -> str:
        with self.slots:
            return self.hasher.hash(password)

    def verify(self, user: User | None, password: str) -> bool:
        with self.slots:
            try:
                self.hasher.verify(user.password_hash if user else self.dummy, password)
            except VerifyMismatchError:
                return False
        return user is not None


class AuthLimits:
    def __init__(self, redis: Redis) -> None:
        self.redis = redis

    def check(self, email: str, peer: str) -> None:
        # The peer may be the application proxy. Its higher ceiling protects the service.
        count_attempt(self.redis, f"ivoire:auth:peer:{digest(peer)}", 300, 60)
        count_attempt(self.redis, f"ivoire:auth:email:{digest(email)}", 10, 600)


class AuthService:
    def __init__(self, db: Database, request: Request) -> None:
        self.db: Session = db
        self.settings: Settings = request.app.state.settings
        self.passwords: Passwords = request.app.state.passwords
        self.limits = AuthLimits(request.app.state.redis)
        self.peer = request.client.host if request.client else "unknown"
        self.token = request.cookies.get(self.settings.cookie_name)

    def register(self, form: Registration, response: Response) -> User:
        self.limits.check(form.email, self.peer)
        user = User(
            email=form.email,
            name=form.name,
            password_hash=self.passwords.hash(form.password.get_secret_value()),
        )
        org = Organization(name=form.name)
        self.db.add_all([user, org])
        try:
            self.db.flush()
        except IntegrityError as exc:
            self.db.rollback()
            if getattr(exc.orig, "sqlstate", None) == "23505":
                raise HTTPException(409, "Cette adresse e-mail est déjà utilisée.") from None
            raise
        self.db.add(Membership(user_id=user.id, organization_id=org.id, role="owner"))
        self._issue_session(user, response)
        return user

    def login(self, form: Credentials, response: Response) -> User:
        self.limits.check(form.email, self.peer)
        user = self.db.scalar(select(User).where(User.email == form.email))
        valid = self.passwords.verify(user, form.password.get_secret_value())
        if not valid or user is None:
            raise HTTPException(401, "Adresse e-mail ou mot de passe incorrect.")
        self._issue_session(user, response)
        return user

    def _revoke(self) -> None:
        if self.token:
            self.db.execute(
                delete(LoginSession).where(LoginSession.token_hash == digest(self.token))
            )

    def _issue_session(self, user: User, response: Response) -> None:
        self._revoke()
        self.db.execute(
            delete(LoginSession).where(
                LoginSession.user_id == user.id, LoginSession.expires_at <= func.now()
            )
        )
        token = secrets.token_urlsafe(32)
        self.db.add(
            LoginSession(
                user_id=user.id,
                token_hash=digest(token),
                expires_at=datetime.now(UTC) + SESSION_DURATION,
            )
        )
        self.db.commit()
        response.set_cookie(
            self.settings.cookie_name,
            token,
            max_age=int(SESSION_DURATION.total_seconds()),
            path="/",
            secure=self.settings.secure,
            httponly=True,
            samesite="lax",
        )

    def current(self) -> User:
        if self.token:
            user = self.db.scalar(
                select(User)
                .join(LoginSession)
                .where(
                    LoginSession.token_hash == digest(self.token),
                    LoginSession.expires_at > func.now(),
                )
            )
            if user:
                return user
        raise HTTPException(401, "Connexion requise.")

    def logout(self, response: Response) -> None:
        self._revoke()
        self.db.commit()
        response.delete_cookie(
            self.settings.cookie_name,
            path="/",
            secure=self.settings.secure,
            httponly=True,
            samesite="lax",
        )


Auth = Annotated[AuthService, Depends(AuthService)]


@router.post("/register", response_model=Profile, status_code=201)
def register(form: Registration, response: Response, auth: Auth) -> User:
    return auth.register(form, response)


@router.post("/login", response_model=Profile)
def login(form: Credentials, response: Response, auth: Auth) -> User:
    return auth.login(form, response)


@router.get("/me", response_model=Profile)
def current_user(auth: Auth) -> User:
    return auth.current()


@router.post("/logout", status_code=204)
def logout(response: Response, auth: Auth) -> None:
    auth.logout(response)


CurrentUser = Annotated[User, Depends(current_user)]
