from datetime import UTC, datetime, timedelta

import pytest
from redis.exceptions import ConnectionError as RedisConnectionError
from sqlalchemy import select

from app.auth import digest
from app.config import Settings
from app.main import app
from app.models import LoginSession, User

AUTH = "/api/v1/auth"


def test_health_and_unavailable_cache(client, monkeypatch, account):
    assert client.get("/api/v1/health/live").status_code == 200
    assert client.get("/api/v1/health/ready").status_code == 200

    def unavailable(*args, **kwargs):
        raise RedisConnectionError("Information interne")

    monkeypatch.setattr(app.state.redis, "ping", unavailable)
    monkeypatch.setattr(app.state.redis, "pipeline", unavailable)
    assert client.get("/api/v1/health/live").status_code == 200
    assert client.get("/api/v1/health/ready").status_code == 503
    response = client.post(f"{AUTH}/register", json=account)
    assert response.status_code == 503
    assert "Information interne" not in response.text


def test_production_requires_https(monkeypatch):
    monkeypatch.setenv("APP_ENV", "production")
    monkeypatch.setenv("APP_ORIGIN", "http://localhost:3000")
    with pytest.raises(ValueError, match="HTTPS"):
        Settings.load()
    monkeypatch.setenv("APP_ORIGIN", "https://ivoire.example.com")
    settings = Settings.load()
    assert settings.secure
    assert settings.cookie_name.startswith("__Host-")


def test_register_login_expiry_and_logout(client, db, account):
    assert client.get(f"{AUTH}/me").status_code == 401
    registered = client.post(
        f"{AUTH}/register", json={**account, "email": account["email"].upper()}
    )
    assert registered.status_code == 201
    profile = registered.json()
    assert profile == {
        "is_admin": False,
        "id": profile["id"],
        "email": account["email"],
        "name": account["name"],
    }
    assert client.get(f"{AUTH}/me").json() == profile
    assert "HttpOnly" in registered.headers["set-cookie"]
    assert "samesite=lax" in registered.headers["set-cookie"].lower()
    token = client.cookies[app.state.settings.cookie_name]
    user = db.scalar(select(User).where(User.email == profile["email"]))
    assert user.password_hash.startswith("$argon2id$")
    assert db.get(LoginSession, digest(token)).user_id == user.id
    db.commit()
    assert client.post(f"{AUTH}/register", json=account).status_code == 409
    assert client.post(f"{AUTH}/logout").status_code == 204
    assert client.get(f"{AUTH}/me").status_code == 401
    assert db.get(LoginSession, digest(token)) is None
    db.commit()
    credentials = {"email": account["email"], "password": account["password"]}
    wrong = {**credentials, "password": "Un autre mot de passe"}
    assert client.post(f"{AUTH}/login", json=wrong).status_code == 401
    assert client.post(f"{AUTH}/login", json=credentials).json() == profile
    current = client.cookies[app.state.settings.cookie_name]
    assert current != token
    db.get(LoginSession, digest(current)).expires_at = datetime.now(UTC) - timedelta(seconds=1)
    db.commit()
    assert client.get(f"{AUTH}/me").status_code == 401


def test_exact_origin_required_for_mutations(client, account):
    origin = client.headers.pop("Origin")
    assert client.post(f"{AUTH}/register", json=account).status_code == 403
    for invalid in [origin + "/", origin + ".example.com", "null", ""]:
        result = client.post(f"{AUTH}/register", headers={"Origin": invalid}, json=account)
        assert result.status_code == 403
        assert isinstance(result.json()["detail"], str)


@pytest.mark.parametrize("password", ["x" * 11, "x" * 129])
def test_password_range(client, account, password):
    result = client.post(f"{AUTH}/register", json={**account, "password": password})
    assert result.status_code == 422
    assert isinstance(result.json()["detail"], str)
    assert password not in result.text


def test_limits_normalized_account_even_with_changing_forwarded_ip(client, account):
    credentials = {"email": account["email"], "password": account["password"]}
    for _ in range(10):
        assert client.post(f"{AUTH}/login", json=credentials).status_code == 401
    result = client.post(
        f"{AUTH}/register",
        json={**account, "email": account["email"].upper()},
        headers={"X-Forwarded-For": "192.0.2.1"},
    )
    assert result.status_code == 429
    assert 0 < int(result.headers["retry-after"]) <= 600


def test_body_limit_before_validation(client):
    for data in (b"x" * 32769, iter([b"x" * 20000, b"x" * 20000])):
        response = client.post(
            f"{AUTH}/register", content=data, headers={"Content-Type": "application/json"}
        )
        assert response.status_code == 413
        assert "no-store" in response.headers["cache-control"]
    assert client.post(f"{AUTH}/register", content=b"x" * 32768).status_code == 422
