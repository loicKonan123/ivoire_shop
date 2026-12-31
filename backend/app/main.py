import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from http import HTTPStatus
from pathlib import Path

from alembic.script import ScriptDirectory
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from redis import Redis
from redis.exceptions import RedisError
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from starlette.exceptions import HTTPException

from app import admin, auth, messages, shops
from app.config import Settings
from app.database import Database, connect
from app.request_limits import RequestSizeLimit

PREFIX = "/api/v1"
SCHEMA_HEADS = set(
    ScriptDirectory(str(Path(__file__).resolve().parents[1] / "migrations")).get_heads()
)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings = Settings.load()
    app.state.settings = settings
    app.state.passwords = auth.Passwords()
    app.state.engine = connect(settings.database)
    app.state.redis = Redis.from_url(
        settings.redis, socket_connect_timeout=2, socket_timeout=2, max_connections=32
    )
    try:
        if os.getenv("APP_ENV") != "local":
            with app.state.engine.connect() as connection:
                if connection.scalar(text("SELECT EXISTS(SELECT FROM shops WHERE local_preview)")):
                    raise RuntimeError("Retirez les aperçus locaux avant le déploiement.")
        yield
    finally:
        app.state.redis.close()
        app.state.engine.dispose()


app = FastAPI(
    title="Ivoire Shop", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None
)
app.add_middleware(RequestSizeLimit, maximum=32 * 1024)
app.include_router(admin.router, prefix=PREFIX)
app.include_router(auth.router, prefix=PREFIX)
app.include_router(shops.router, prefix=PREFIX)
app.include_router(messages.router, prefix=PREFIX)


def error(status: int, message: str, headers: dict | None = None) -> JSONResponse:
    return JSONResponse({"detail": message}, status_code=status, headers=headers)


@app.middleware("http")
async def protect(request: Request, call_next):
    if request.method not in {"GET", "HEAD", "OPTIONS"} and request.headers.getlist("origin") != [
        request.app.state.settings.origin
    ]:
        response = error(403, "Origine de la requête refusée.")
    else:
        response = await call_next(request)
    response.headers["Cache-Control"] = "private, no-store"
    response.headers["X-Content-Type-Options"] = "nosniff"
    return response


@app.exception_handler(RequestValidationError)
async def invalid_request(request: Request, exc: RequestValidationError):
    return error(422, "Données invalides. Vérifiez les champs et leur longueur.")


@app.exception_handler(HTTPException)
async def http_error(request: Request, exc: HTTPException):
    messages = {
        HTTPStatus.NOT_FOUND.phrase: "Ressource introuvable.",
        HTTPStatus.METHOD_NOT_ALLOWED.phrase: "Méthode non autorisée.",
    }
    return error(exc.status_code, messages.get(exc.detail, exc.detail), exc.headers)


@app.exception_handler(RedisError)
@app.exception_handler(SQLAlchemyError)
async def unavailable(request: Request, exc: Exception):
    return error(503, "Service temporairement indisponible.")


@app.exception_handler(Exception)
async def internal_error(request: Request, exc: Exception):
    return error(500, "Une erreur interne est survenue.")


@app.get(PREFIX + "/health/live")
def live() -> dict[str, str]:
    return {"status": "ok"}


@app.get(PREFIX + "/health/ready")
def ready(request: Request, db: Database) -> dict[str, str]:
    versions = set(db.scalars(text("SELECT version_num FROM alembic_version")))
    if versions != SCHEMA_HEADS or not request.app.state.redis.ping():
        raise HTTPException(503, "Service temporairement indisponible.")
    return {"status": "ok"}
