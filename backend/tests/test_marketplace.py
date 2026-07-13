"""Step 6 — GET /buyer/marketplace + /buyer/marketplace/{file_id}."""

from __future__ import annotations

import uuid
from decimal import Decimal

from app.core.database import SessionLocal
from app.core.security import hash_password
from app.models.encrypted_file import EncryptedFile
from app.models.user import User, UserRole


def _seed_seller_files():
    db = SessionLocal()
    try:
        seller = User(
            email=f"s_{uuid.uuid4().hex}@ex.com",
            password_hash=hash_password("xxxxxxxxxx"),
            role=UserRole.seller,
        )
        db.add(seller)
        db.flush()
        a1 = EncryptedFile(seller_id=seller.id, title="A1", storage_key="k", file_hash_sha256="h", price=Decimal("1.00"), is_active=True)
        a2 = EncryptedFile(seller_id=seller.id, title="A2", storage_key="k", file_hash_sha256="h", price=Decimal("2.00"), is_active=True)
        inactive = EncryptedFile(seller_id=seller.id, title="X", storage_key="k", file_hash_sha256="h", price=Decimal("3.00"), is_active=False)
        db.add_all([a1, a2, inactive])
        db.commit()
        return str(a1.id), str(a2.id), str(inactive.id)
    finally:
        db.close()


def test_marketplace_excludes_inactive_and_paginates(client):
    _a1, _a2, inactive = _seed_seller_files()
    r = client.get("/buyer/marketplace?page=1")
    assert r.status_code == 200
    items = r.json()
    assert isinstance(items, list)
    assert len(items) <= 20
    assert all(it["is_active"] is True for it in items)
    assert inactive not in {it["id"] for it in items}


def test_marketplace_is_public(client):
    r = client.get("/buyer/marketplace")
    assert r.status_code == 200


def test_marketplace_detail_active_ok(client):
    a1, _a2, _inactive = _seed_seller_files()
    r = client.get(f"/buyer/marketplace/{a1}")
    assert r.status_code == 200
    assert r.json()["id"] == a1


def test_marketplace_detail_inactive_404(client):
    _a1, _a2, inactive = _seed_seller_files()
    r = client.get(f"/buyer/marketplace/{inactive}")
    assert r.status_code == 404


def test_marketplace_detail_missing_404(client):
    r = client.get(f"/buyer/marketplace/{uuid.uuid4()}")
    assert r.status_code == 404
