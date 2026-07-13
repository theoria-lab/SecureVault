"""Step 6 — /buyer/purchase blocked pre-payment when the seller has 0 credits."""

from __future__ import annotations

import uuid
from decimal import Decimal

from sqlalchemy import func, select

from app.core.database import SessionLocal
from app.core.security import hash_password
from app.models.encrypted_file import EncryptedFile
from app.models.transaction import Transaction
from app.models.user import User, UserRole
from app.services import payment_service


def _seed_file(*, keys_remaining):
    db = SessionLocal()
    try:
        seller = User(
            email=f"s_{uuid.uuid4().hex}@ex.com",
            password_hash=hash_password("xxxxxxxxxx"),
            role=UserRole.seller,
            keys_remaining=keys_remaining,
        )
        db.add(seller)
        db.flush()
        ef = EncryptedFile(seller_id=seller.id, title="t", storage_key="k", file_hash_sha256="h", price=Decimal("9.99"), is_active=True)
        db.add(ef)
        db.commit()
        return str(ef.id)
    finally:
        db.close()


def _register_buyer(client):
    email = f"buyer_{uuid.uuid4().hex}@example.com"
    r = client.post("/auth/register", json={"email": email, "password": "Sup3rSecret!"})
    assert r.status_code == 201
    db = SessionLocal()
    try:
        uid = db.execute(select(User.id).where(User.email == email)).scalar_one()
    finally:
        db.close()
    return {"Authorization": f"Bearer {r.json()['access_token']}"}, uid


def test_purchase_blocked_when_seller_out_of_credits(client, monkeypatch):
    calls = []
    monkeypatch.setattr(
        payment_service, "create_order", lambda amount, receipt: (calls.append(1), "order_x")[1]
    )
    fid = _seed_file(keys_remaining=0)
    headers, uid = _register_buyer(client)
    r = client.post("/buyer/purchase", json={"file_id": fid}, headers=headers)
    assert r.status_code == 409
    assert r.json()["error_code"] == "SELLER_OUT_OF_CREDITS"
    assert calls == []  # order was never created (blocked pre-payment)
    db = SessionLocal()
    try:
        n = db.execute(
            select(func.count()).select_from(Transaction).where(Transaction.buyer_id == uid)
        ).scalar_one()
        assert n == 0  # no transaction created
    finally:
        db.close()


def test_purchase_allowed_when_seller_has_credits(client, monkeypatch):
    order = f"order_ok_{uuid.uuid4().hex[:10]}"
    monkeypatch.setattr(payment_service, "create_order", lambda amount, receipt: order)
    fid = _seed_file(keys_remaining=3)
    headers, _uid = _register_buyer(client)
    r = client.post("/buyer/purchase", json={"file_id": fid}, headers=headers)
    assert r.status_code == 200
    assert r.json()["razorpay_order_id"] == order
