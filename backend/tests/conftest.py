import os
from collections.abc import Iterator
from urllib.parse import urlsplit
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from app.config import Settings
from app.database import session
from app.main import app


@pytest.fixture
def account() -> dict:
    return {
        "email": f"account-{uuid4()}@example.com",
        "name": "Compte de test",
        "password": "Un secret de test !",
    }


@pytest.fixture
def store() -> dict:
    return {
        "name": f"Vitrine-{uuid4()}",
        "city": "Abidjan",
        "category": "mode",
        "description": "Collection de vêtements de test.",
    }


@pytest.fixture
def client() -> Iterator[TestClient]:
    settings = Settings.load()
    if (
        os.getenv("APP_ENV") != "local"
        or not make_url(settings.database).database.endswith("_test")
        or urlsplit(settings.redis).path != "/1"
    ):
        pytest.fail("Utilisez APP_ENV=local, une base *_test et la base Redis /1.")
    with TestClient(app, base_url=settings.origin, headers={"Origin": settings.origin}) as client:
        # Requests may commit. Savepoints keep them inside this test's rollback.
        with app.state.engine.connect() as connection:
            transaction = connection.begin()

            def isolated_session() -> Iterator[Session]:
                with Session(
                    connection, expire_on_commit=False, join_transaction_mode="create_savepoint"
                ) as db:
                    yield db

            app.dependency_overrides[session] = isolated_session
            try:
                yield client
            finally:
                app.dependency_overrides.clear()
                transaction.rollback()


@pytest.fixture
def db(client) -> Iterator[Session]:
    yield from app.dependency_overrides[session]()
