from uuid import UUID, uuid4

import pytest
from sqlalchemy import select

from app.models import Approval, Membership
from app.review import CHECKS, ReviewError, Reviews

REGISTER = "/api/v1/auth/register"
MINE = "/api/v1/me/shops"
PUBLIC = "/api/v1/shops"


def test_private_shops_are_scoped_to_the_owner(client, db, account, store):
    assert client.get(MINE).status_code == 401
    assert client.post(MINE, json=store).status_code == 401
    assert client.post(REGISTER, json=account).status_code == 201
    created = client.post(MINE, json=store)
    assert created.status_code == 201
    shop = created.json()
    assert shop == {"id": shop["id"], "local_preview": False, "status": "draft", **store}
    assert client.get(MINE).json() == [shop]
    assert client.get(PUBLIC, params={"q": store["name"]}).json() == {"items": [], "total": 0}
    second = client.post(REGISTER, json={**account, "email": f"{uuid4()}@example.com"}).json()
    url = f"{MINE}/{shop['id']}"
    assert client.get(MINE).json() == []
    assert client.put(url, json=store).status_code == 404
    assert client.post(f"{url}/submit").status_code == 404
    membership = db.scalar(select(Membership).where(Membership.user_id == UUID(second["id"])))
    membership.role = "member"
    db.commit()
    assert client.get(MINE).status_code == 403
    assert client.post(MINE, json=store).status_code == 403


def test_shop_validation_and_no_publication_by_request(client, account, store):
    assert client.post(REGISTER, json=account).status_code == 201
    for change in [
        {"status": "published"},
        {"organization_id": str(uuid4())},
        {"name": " "},
        {"category": "inconnue"},
        {"city": "A"},
        {"description": "court"},
        {"description": "x" * 1001},
    ]:
        result = client.post(MINE, json={**store, **change})
        assert result.status_code == 422
        assert isinstance(result.json()["detail"], str)
    assert client.get(MINE).json() == []
    assert client.get(PUBLIC, params={"limit": 101}).status_code == 422
    assert client.get(PUBLIC, params={"offset": -1}).status_code == 422


def test_review_is_independent_and_bound_to_one_submission(client, db, account, store, monkeypatch):
    operator = f"operator-{uuid4()}@example.com"
    assert client.post(REGISTER, json={**account, "email": operator}).status_code == 201
    assert client.post(REGISTER, json=account).status_code == 201
    shop = client.post(MINE, json=store).json()
    url = f"{MINE}/{shop['id']}"
    review = Reviews(db)
    reference = f"dossier-{uuid4()}"
    checks = set(CHECKS)

    def submit():
        assert client.post(f"{url}/submit").json()["status"] == "pending"
        pending = next(item for item in review.pending() if item["id"] == shop["id"])
        db.commit()
        return UUID(pending["submission_id"])

    first = submit()
    assert client.post(f"{url}/submit").status_code == 409
    assert client.get(PUBLIC, params={"q": store["name"]}).json()["total"] == 0
    monkeypatch.delenv("IVOIRE_OPERATOR_EMAILS", raising=False)
    with pytest.raises(ReviewError, match="non autorisé"):
        review.approve(first, operator, reference, checks)
    monkeypatch.setenv("IVOIRE_OPERATOR_EMAILS", f"{operator},{account['email']}")
    with pytest.raises(ReviewError, match="propre vitrine"):
        review.approve(first, account["email"], reference, checks)
    db.rollback()
    with pytest.raises(ReviewError, match="SMS"):
        review.approve(first, operator, reference, checks - {"sms"})

    changed = {**store, "description": "Une nouvelle collection pour les tests."}
    assert client.put(url, json=changed).json()["status"] == "draft"
    second = submit()
    assert first != second
    with pytest.raises(ReviewError, match="remplacée"):
        review.approve(first, operator, reference, checks)
    db.rollback()
    review.approve(second, operator, reference, checks)
    approval = db.get(Approval, second)
    assert approval.reviewed["shop"]["description"] == changed["description"]
    assert "sms" in approval.reviewed["checks"]
    db.commit()

    params = {"q": store["name"].lower(), "city": "ABIDJAN", "category": "mode"}
    public = client.get(PUBLIC, params=params)
    assert public.json() == {
        "items": [{"id": shop["id"], "local_preview": False, "status": "published", **changed}],
        "total": 1,
    }
    assert client.get(PUBLIC, params={**params, "offset": 1}).json() == {"items": [], "total": 1}
    assert client.get(PUBLIC, params={**params, "city": "Bouaké"}).json()["total"] == 0
    assert client.get(PUBLIC, params={**params, "category": "autres"}).json()["total"] == 0
    assert client.put(url, json=store).json()["status"] == "draft"
    assert client.get(PUBLIC, params=params).json()["total"] == 0
