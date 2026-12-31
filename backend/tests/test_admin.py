from uuid import UUID, uuid4

from app.manage_admin import set_admin
from app.models import Approval, Shop
from app.review import CHECKS

ADMIN = "/api/v1/admin/shops"
REGISTER = "/api/v1/auth/register"
MINE = "/api/v1/me/shops"


def login(client, account):
    result = client.post(
        "/api/v1/auth/login", json={key: account[key] for key in ("email", "password")}
    )
    assert result.status_code == 200
    return result.json()


def test_access_and_revocation(client, db, account, store):
    assert client.get(ADMIN).status_code == 401
    assert client.post(REGISTER, json={**account, "is_admin": True}).status_code == 422
    user_id = UUID(client.post(REGISTER, json=account).json()["id"])
    assert client.get(ADMIN).status_code == 403
    assert client.post(MINE, json={**store, "local_preview": True}).status_code == 422
    shop_id = client.post(MINE, json=store).json()["id"]
    client.post(f"{MINE}/{shop_id}/submit")
    form = {"reference": str(uuid4()), "checks": list(CHECKS)}
    assert client.post(f"{ADMIN}/{uuid4()}/approve", json=form).status_code == 403
    set_admin(db, user_id, True)
    assert client.get(ADMIN).status_code == 401
    assert login(client, account)["is_admin"]
    queue = client.get(ADMIN).json()
    own = next(item for item in queue["items"] if item["id"] == shop_id)
    assert own["own"]
    url = f"{ADMIN}/{own['submission_id']}/approve"
    assert client.post(url, json=form).status_code == 409
    set_admin(db, user_id, False)
    assert client.get(ADMIN).status_code == 401
    assert not login(client, account)["is_admin"]
    assert client.post(url, json=form).status_code == 403


def test_admin_publishes_independent_submission(client, db, account, store):
    client.post(REGISTER, json=account)
    shop_id = client.post(MINE, json=store).json()["id"]
    client.post(f"{MINE}/{shop_id}/submit")
    operator = {**account, "email": f"{uuid4()}@example.com"}
    uid = UUID(client.post(REGISTER, json=operator).json()["id"])
    set_admin(db, uid, True)
    login(client, operator)
    item = next(item for item in client.get(ADMIN).json()["items"] if item["id"] == shop_id)
    assert not item["own"]
    submission = UUID(item["submission_id"])
    url = f"{ADMIN}/{submission}/approve"
    form = {"reference": str(uuid4()), "checks": list(CHECKS)}
    assert client.post(url, json={**form, "operator_id": str(uid)}).status_code == 422
    assert client.post(url, json={**form, "checks": []}).status_code == 409
    assert client.post(url, json=form, headers={"origin": "https://example.com"}).status_code == 403
    assert client.post(url, json=form).status_code == 204
    assert client.post(url, json=form).status_code == 409
    assert db.get(Approval, submission).operator_id == uid
    assert any(
        row["id"] == shop_id for row in client.get(ADMIN + "?status=published").json()["items"]
    )


def test_edit_removes_preview(client, db, account, store):
    client.post(REGISTER, json=account)
    shop_id = client.post(MINE, json=store).json()["id"]
    client.post(f"{MINE}/{shop_id}/submit")
    shop = db.get(Shop, UUID(shop_id))
    shop.local_preview = True
    shop.status = "published"
    db.commit()
    assert client.get(MINE).json()[0]["local_preview"]
    draft = client.put(f"{MINE}/{shop_id}", json=store).json()
    assert draft["status"] == "draft" and not draft["local_preview"]


def test_correction_private_and_bound_to_submission(client, db, account, store):
    from app.models import CorrectionRequest

    client.post(REGISTER, json=account)
    shop_id = client.post(MINE, json=store).json()["id"]
    url = f"{MINE}/{shop_id}"
    client.post(url + "/submit")
    operator = {**account, "email": f"{uuid4()}@example.com"}
    uid = UUID(client.post(REGISTER, json=operator).json()["id"])
    set_admin(db, uid, True)
    login(client, operator)
    submission = next(
        item["submission_id"] for item in client.get(ADMIN).json()["items"] if item["id"] == shop_id
    )
    endpoint = f"{ADMIN}/{submission}/request-changes"
    feedback = {"reason": "Veuillez préciser les services proposés."}
    for invalid in ["  ", "a" * 1001, "\x00"]:
        assert client.post(endpoint, json={"reason": invalid}).status_code == 422
    assert client.post(endpoint, json={**feedback, "operator_id": str(uid)}).status_code == 422
    assert client.post(endpoint, json=feedback).status_code == 204
    assert client.post(endpoint, json=feedback).status_code == 409
    decision = {"reference": str(uuid4()), "checks": list(CHECKS)}
    assert client.post(f"{ADMIN}/{submission}/approve", json=decision).status_code == 409
    correction = db.get(CorrectionRequest, UUID(submission))
    assert correction.operator_id == uid and correction.reason == feedback["reason"]
    db.commit()
    queue = client.get(ADMIN + "?status=correction").json()
    assert queue["correction"] >= 1 and any(
        row["correction_reason"] == feedback["reason"] for row in queue["items"]
    )
    assert client.get(MINE).json() == []
    assert client.get("/api/v1/shops", params={"q": store["name"]}).json()["total"] == 0
    login(client, account)
    mine = client.get(MINE).json()[0]
    assert mine["correction_reason"] == feedback["reason"] and mine["status"] == "correction"
    assert "operator_id" not in mine
    assert client.post(url + "/submit").status_code == 409
    assert client.put(url, json=store).status_code == 409
    assert (
        client.put(
            url, json={**store, "description": "Création et retouches de vêtements."}
        ).json()["status"]
        == "draft"
    )
    assert "correction_reason" not in client.get(MINE).json()[0]
    assert client.post(url + "/submit").status_code == 200
    login(client, operator)
    latest = next(
        item["submission_id"] for item in client.get(ADMIN).json()["items"] if item["id"] == shop_id
    )
    assert latest != submission
    assert client.post(endpoint, json=feedback).status_code == 409
    assert client.post(f"{ADMIN}/{latest}/approve", json=decision).status_code == 204
    public = client.get("/api/v1/shops", params={"q": store["name"]}).json()["items"][0]
    assert "correction_reason" not in public


def test_only_independent_admin_can_request_changes(client, db, account, store):
    form = {"reason": "Merci de corriger la ville."}
    assert client.post(f"{ADMIN}/{uuid4()}/request-changes", json=form).status_code == 401
    uid = UUID(client.post(REGISTER, json=account).json()["id"])
    shop_id = client.post(MINE, json=store).json()["id"]
    client.post(f"{MINE}/{shop_id}/submit")
    assert client.post(f"{ADMIN}/{uuid4()}/request-changes", json=form).status_code == 403
    set_admin(db, uid, True)
    login(client, account)
    item = next(item for item in client.get(ADMIN).json()["items"] if item["id"] == shop_id)
    assert (
        client.post(f"{ADMIN}/{item['submission_id']}/request-changes", json=form).status_code
        == 409
    )
    assert client.get(MINE).json()[0]["status"] == "pending"


def publish_for_moderation(client, db, account, store):
    owner_id = UUID(client.post(REGISTER, json=account).json()["id"])
    shop_id = client.post(MINE, json=store).json()["id"]
    client.post(f"{MINE}/{shop_id}/submit")
    operator = {**account, "name": "Modération", "email": f"{uuid4()}@example.com"}
    uid = UUID(client.post(REGISTER, json=operator).json()["id"])
    set_admin(db, uid, True)
    login(client, operator)
    submission = next(
        x["submission_id"] for x in client.get(ADMIN).json()["items"] if x["id"] == shop_id
    )
    base = f"{ADMIN}/{submission}"
    form = {"reference": str(uuid4()), "checks": list(CHECKS)}
    assert client.post(base + "/approve", json=form).status_code == 204
    return base, shop_id, operator, owner_id


def test_suspension_visibility_and_messaging(client, db, account, store):
    base, shop_id, operator, _ = publish_for_moderation(client, db, account, store)
    contact = f"/api/v1/shops/{shop_id}/messages"
    thread = client.post(contact, json={"text": "Ouvert demain ?"}).json()
    history = "/api/v1/threads/" + thread["id"] + "/messages"
    form = {"reason": "Justificatif à revoir.", "last_suspension_id": None}
    assert client.post(base + "/suspend", json=form).status_code == 204
    assert client.post(base + "/suspend", json=form).status_code == 409
    assert client.post(contact, json={"text": "Bonjour"}).status_code == 404
    assert client.post(history, json={"text": "Bonjour"}).status_code == 409
    assert not client.get(history).json()["thread"]["can_send"]
    assert form["reason"] not in client.get(history).text
    assert client.get("/api/v1/shops", params={"q": store["name"]}).json()["total"] == 0
    overview = client.get(ADMIN + "?status=suspended").json()
    item = next(x for x in overview["items"] if x["id"] == shop_id)
    assert item["suspension_reason"] == form["reason"] and overview["suspended"] >= 1
    login(client, account)
    mine = client.get(MINE).json()[0]
    assert mine["status"] == "suspended" and mine["suspension_reason"] == form["reason"]
    assert "last_suspension_id" not in mine
    assert client.put(f"{MINE}/{shop_id}", json=store).status_code == 409
    assert client.post(f"{MINE}/{shop_id}/submit").status_code == 409
    assert client.post(history, json={"text": "Réponse"}).status_code == 409
    assert client.get(base + "/suspensions").status_code == 403
    login(client, operator)
    restore = {"reason": "Justificatif reçu.", "last_suspension_id": item["last_suspension_id"]}
    assert client.post(base + "/restore", json=restore).status_code == 204
    assert client.post(history, json={"text": "Merci !"}).status_code == 201
    public = client.get("/api/v1/shops", params={"q": store["name"]}).json()["items"][0]
    assert public["id"] == shop_id and "suspension_reason" not in public
    assert client.post(base + "/suspend", json=form).status_code == 409
    assert (
        client.post(base + "/suspend", json={**restore, "reason": "Nouveau contrôle."}).status_code
        == 204
    )
    assert client.post(base + "/restore", json=restore).status_code == 409
    rows = client.get(base + "/suspensions").json()
    assert len(rows) == 2 and rows[0]["restored_at"] is None
    assert rows[1]["restore_reason"] == restore["reason"]
    assert rows[1]["operator"] == rows[1]["restored_by"] == operator["name"]
    assert client.get(base + "/suspensions", params={"before": rows[0]["id"]}).json() == rows[1:]


def test_suspension_requires_independent_admin_and_valid_reason(client, db, account, store):
    base, shop_id, operator, owner_id = publish_for_moderation(client, db, account, store)
    form = {"reason": "Contrôle en cours.", "last_suspension_id": None}
    for reason in ["   ", "x" * 1001, "\x00"]:
        assert client.post(base + "/suspend", json={**form, "reason": reason}).status_code == 422
    assert client.post(base + "/restore", json=form).status_code == 422
    login(client, account)
    assert client.post(base + "/suspend", json=form).status_code == 403
    set_admin(db, owner_id, True)
    login(client, account)
    assert client.post(base + "/suspend", json=form).status_code == 409
    assert client.get(base + "/suspensions").status_code == 403
    login(client, operator)
    assert client.post(base + "/suspend", json=form).status_code == 204
    record = client.get(base + "/suspensions").json()[0]
    login(client, account)
    assert (
        client.post(
            base + "/restore", json={**form, "last_suspension_id": record["id"]}
        ).status_code
        == 409
    )
    assert client.get(MINE).json()[0]["status"] == "suspended"
