import os
from dataclasses import dataclass
from urllib.parse import urlsplit

from sqlalchemy.engine import make_url


def database_url() -> str:
    url = make_url(os.environ["DATABASE_URL"])
    if url.drivername not in {"postgresql", "postgresql+psycopg"} or not url.database:
        raise ValueError("DATABASE_URL doit désigner une base PostgreSQL.")
    return url.set(drivername="postgresql+psycopg").render_as_string(hide_password=False)


@dataclass(frozen=True, slots=True)
class Settings:
    origin: str
    secure: bool
    database: str
    redis: str

    @property
    def cookie_name(self) -> str:
        return "__Host-ivoire_session" if self.secure else "ivoire_session"

    @classmethod
    def load(cls) -> "Settings":
        env = os.getenv("APP_ENV", "production")
        if env not in {"local", "production"}:
            raise ValueError("APP_ENV doit valoir local ou production.")
        origin = os.environ["APP_ORIGIN"]
        url = urlsplit(origin)
        if (
            not url.hostname
            or url.username is not None
            or origin != f"{url.scheme}://{url.netloc}"
            or url.scheme not in {"http", "https"}
            or (env != "local" and url.scheme != "https")
        ):
            raise ValueError("APP_ORIGIN doit être une origine exacte, en HTTPS en production.")
        return cls(origin, url.scheme == "https", database_url(), os.environ["REDIS_URL"])
