"""Step 5 — POST /buyer/purchase (Razorpay order creation mocked)."""

from __future__ import annotations

import uuid
from decimal import Decimal

from sqlalchemy import select

from app.core.database import SessionLocal
from app.core.security import hash_password
from app.models.encrypted_file import EncryptedFile
from app.models.transaction import Transaction, TransactionStatus
from app.models.user import User, UserRole
from app.services import payment_service


def _seed_file(*, is_active=True, price="9.99"):
    db = SessionLocal()
    try:
        seller = User(
            email=f"s_{uuid.uuid4().hex}@ex.com",
            password_hash=hash_password("xxxxxxxxxx"),
            role=UserRole.seller,
            keys_remaining=10,  # funded so the Step 6 pre-payment credit check passes
        )
        db.add(seller)
        db.flush()
        ef = EncryptedFile(
            seller_id=seller.id,
            title="t",
            storage_key="k",
            file_hash_sha256="h",
            price=Decimal(price),
            is_active=is_active,
        )
        db.add(ef)
        db.commit()
        return str(ef.id)
    finally:
        db.close()


def _buyer_headers(client):
    email = f"buyer_{uuid.uuid4().hex}@example.com"
    r = client.post("/auth/register", json={"email": email, "password": "Sup3rSecret!"})
    assert r.status_code == 201
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_purchase_valid_file_creates_transaction(client, monkeypatch):
    fake_order = f"order_{uuid.uuid4().hex[:14]}"
    monkeypatch.setattr(payment_service, "create_order", lambda amount, receipt: fake_order)
    fid = _seed_file(price="9.99")
    r = client.post("/buyer/purchase", json={"file_id": fid}, headers=_buyer_headers(client))
    assert r.status_code == 200, r.text
    assert r.json()["razorpay_order_id"] == fake_order
    assert r.json()["amount"] == 9.99
    db = SessionLocal()
    try:
        txn = db.execute(
            select(Transaction).where(Transaction.razorpay_order_id == fake_order)
        ).scalar_one()
        assert txn.status == TransactionStatus.created
        assert txn.file_id is not None
        assert txn.license_key_id is None
    finally:
        db.close()


def test_purchase_nonexistent_file_404(client, monkeypatch):
    monkeypatch.setattr(payment_service, "create_order", lambda amount, receipt: "order_nope")
    r = client.post(
        "/buyer/purchase", json={"file_id": str(uuid.uuid4())}, headers=_buyer_headers(client)
    )
    assert r.status_code == 404


def test_purchase_inactive_file_404(client, monkeypatch):
    monkeypatch.setattr(payment_service, "create_order", lambda amount, receipt: "order_nope")
    fid = _seed_file(is_active=False)
    r = client.post("/buyer/purchase", json={"file_id": fid}, headers=_buyer_headers(client))
    assert r.status_code == 404


def test_purchase_requires_auth(client):
    r = client.post("/buyer/purchase", json={"file_id": str(uuid.uuid4())})
    assert r.status_code == 401
