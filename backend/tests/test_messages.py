from datetime import UTC, datetime
from uuid import UUID, uuid4

import pytest
from sqlalchemy import select

from app.main import app
from app.models import Membership, Shop

REGISTER = "/api/v1/auth/register"
MINE = "/api/v1/me/shops"
THREADS = "/api/v1/threads"


def login(client, account):
    credentials = {"email": account["email"], "password": account["password"]}
    assert client.post("/api/v1/auth/login", json=credentials).status_code == 200


@pytest.fixture
def published(client, db, account, store):
    assert client.post(REGISTER, json=account).status_code == 201
    shop = client.post(MINE, json=store).json()
    # The separate review workflow has its own tests. Set up a published shop for messaging.
    record = db.get(Shop, UUID(shop["id"]))
    record.status = "published"
    record.submission_id = uuid4()
    db.commit()
    return shop["id"]


def test_both_participants_can_read_and_reply(client, account, store, published):
    contact = f"/api/v1/shops/{published}/messages"
    assert client.post(contact, json={"text": "Bonjour"}).status_code == 403
    customer = {**account, "name": "Fatou", "email": f"{uuid4()}@example.com"}
    assert client.post(REGISTER, json=customer).status_code == 201
    first = client.post(contact, json={"text": " Bonjour "})
    assert first.status_code == 201
    thread = first.json()
    assert thread == {
        "id": thread["id"],
        "shop_name": store["name"],
        "other_name": store["name"],
        "as_owner": False,
        "can_send": True,
        "updated_at": thread["updated_at"],
    }
    assert datetime.fromisoformat(thread["updated_at"]).tzinfo == UTC
    # Reusing the entry point must append to the same conversation.
    followup = client.post(contact, json={"text": "Quel est votre horaire ?"}).json()
    assert followup["id"] == thread["id"]
    assert client.get(THREADS).json() == {"items": [followup], "total": 1}
    history = f"{THREADS}/{thread['id']}/messages"

    login(client, account)
    inbox = client.get(THREADS).json()
    assert inbox["items"][0] == {**followup, "other_name": "Fatou", "as_owner": True}
    assert customer["email"] not in str(inbox)
    response = client.post(history, json={"text": "Ouvert à 8 h"})
    assert response.status_code == 201
    reply = response.json()
    assert reply["mine"] is True
    assert datetime.fromisoformat(reply["created_at"]).tzinfo == UTC
    last = client.get(history, params={"limit": 2}).json()
    assert last["has_more"] is True
    assert last["thread"]["updated_at"] == reply["created_at"]
    assert last["items"][-1] == reply
    assert last["items"][0]["mine"] is False
    previous = client.get(history, params={"before": last["items"][0]["id"], "limit": 2}).json()
    assert previous["has_more"] is False
    assert [row["text"] for row in previous["items"]] == ["Bonjour"]

    login(client, customer)
    messages = client.get(history).json()["items"]
    assert [row["mine"] for row in messages] == [True, True, False]
    assert [row["text"] for row in messages] == [
        "Bonjour",
        "Quel est votre horaire ?",
        "Ouvert à 8 h",
    ]
    assert [row["id"] for row in messages] == sorted(row["id"] for row in messages)


def test_unrelated_accounts_cannot_read_or_write_a_thread(client, db, account, published):
    contact = f"/api/v1/shops/{published}/messages"
    assert (
        client.post(REGISTER, json={**account, "email": f"{uuid4()}@example.com"}).status_code
        == 201
    )
    row = client.post(contact, json={"text": "Bonjour"}).json()
    history = f"{THREADS}/{row['id']}/messages"
    other = client.post(REGISTER, json={**account, "email": f"{uuid4()}@example.com"}).json()
    assert client.get(THREADS).json() == {"items": [], "total": 0}
    assert client.get(history).status_code == 404
    assert client.post(history, json={"text": "Bonjour"}).status_code == 404
    second = client.post(contact, json={"text": "Autre client"}).json()
    assert second["id"] != row["id"]
    login(client, account)
    first_page = client.get(THREADS, params={"limit": 1}).json()
    assert first_page["total"] == 2
    assert first_page["items"][0]["id"] == second["id"]
    assert client.get(THREADS, params={"offset": 1}).json()["items"][0]["id"] == row["id"]

    org_id = db.scalar(select(Shop.organization_id).where(Shop.id == UUID(published)))
    membership = db.scalar(select(Membership).where(Membership.organization_id == org_id))
    membership.role = "member"
    db.commit()
    assert client.get(history).status_code == 404
    assert client.post(history, json={"text": "Bonjour"}).status_code == 404
    assert client.get(THREADS).json()["total"] == 0
    assert other["email"] not in str(first_page)

    assert client.post("/api/v1/auth/logout").status_code == 204
    assert client.get(THREADS).status_code == 401
    assert client.get(history).status_code == 401
    assert client.post(contact, json={"text": "Bonjour"}).status_code == 401
    assert client.post(history, json={"text": "Bonjour"}).status_code == 401


def test_unpublished_shop_preserves_private_read_only_history(client, account, store, published):
    contact = f"/api/v1/shops/{published}/messages"
    customer = {**account, "email": f"{uuid4()}@example.com"}
    assert client.post(REGISTER, json=customer).status_code == 201
    row = client.post(contact, json={"text": "Bonjour"}).json()
    history = f"{THREADS}/{row['id']}/messages"

    login(client, account)
    changed = {**store, "name": "Nouveau nom confidentiel"}
    assert client.put(f"{MINE}/{published}", json=changed).status_code == 200
    assert client.post(history, json={"text": "Réponse"}).status_code == 409
    login(client, customer)
    assert client.post(contact, json={"text": "Contact"}).status_code == 404
    assert client.post(history, json={"text": "Contact"}).status_code == 409
    result = client.get(history).json()
    assert result["thread"] == {**row, "can_send": False}
    assert result["items"][0]["text"] == "Bonjour"
    assert changed["name"] not in client.get(THREADS).text


def test_message_validation_and_rate_limit(client, account, published):
    contact = f"/api/v1/shops/{published}/messages"
    customer = client.post(REGISTER, json={**account, "email": f"{uuid4()}@example.com"}).json()
    for text in ("", "   ", "a" * 2001, "a\x00b"):
        assert client.post(contact, json={"text": text}).status_code == 422
    assert (
        client.post(contact, json={"text": "bonjour", "author_id": str(uuid4())}).status_code == 422
    )
    assert client.get(THREADS).json()["total"] == 0
    row = client.post(contact, json={"text": "a" * 2000}).json()
    history = f"{THREADS}/{row['id']}/messages"
    assert client.get(history, params={"before": 0}).status_code == 422
    assert client.get(history, params={"limit": 101}).status_code == 422
    app.state.redis.set(f"ivoire:messages:{customer['id']}", 30, ex=60)
    for endpoint in (contact, history):
        response = client.post(endpoint, json={"text": "Contact"})
        assert response.status_code == 429
        assert 1 <= int(response.headers["retry-after"]) <= 60
    assert len(client.get(history).json()["items"]) == 1
