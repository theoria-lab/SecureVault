"""Commission calculation + per-transaction recording (the commission ledger)."""

from __future__ import annotations

import uuid
from decimal import Decimal

from sqlalchemy import select

from app.core.database import SessionLocal
from app.core.security import hash_password
from app.models.encrypted_file import EncryptedFile
from app.models.transaction import Transaction
from app.models.user import User, UserRole
from app.services import commission_service, payment_service

_BRACKETS = [
    {"min": 0, "max": 500, "rate": 10},
    {"min": 500, "max": 2000, "rate": 15},
    {"min": 2000, "max": 999999, "rate": 20},
]


def test_compute_commission_uses_matching_bracket(monkeypatch):
    monkeypatch.setattr(commission_service, "load_brackets", lambda: _BRACKETS)
    assert commission_service.compute_commission(300) == (Decimal("10"), Decimal("30.00"))
    assert commission_service.compute_commission(1000) == (Decimal("15"), Decimal("150.00"))
    assert commission_service.compute_commission(5000) == (Decimal("20"), Decimal("1000.00"))


def test_purchase_records_commission_on_transaction(client, monkeypatch):
    monkeypatch.setattr(commission_service, "load_brackets", lambda: _BRACKETS)
    order = f"order_{uuid.uuid4().hex[:12]}"
    monkeypatch.setattr(payment_service, "create_order", lambda amount, receipt: order)

    db = SessionLocal()
    try:
        seller = User(
            email=f"s_{uuid.uuid4().hex}@ex.com",
            password_hash=hash_password("xxxxxxxxxx"),
            role=UserRole.seller,
            keys_remaining=5,
        )
        db.add(seller)
        db.flush()
        ef = EncryptedFile(
            seller_id=seller.id,
            title="Priced Item",
            storage_key="k",
            file_hash_sha256="h",
            price=Decimal("1000.00"),
        )
        db.add(ef)
        db.commit()
        file_id = str(ef.id)
    finally:
        db.close()

    email = f"u_{uuid.uuid4().hex}@example.com"
    tok = client.post("/auth/register", json={"email": email, "password": "Sup3rSecret!"}).json()["access_token"]
    resp = client.post("/buyer/purchase", json={"file_id": file_id}, headers={"Authorization": f"Bearer {tok}"})
    assert resp.status_code == 200, resp.text

    db = SessionLocal()
    try:
        txn = db.execute(
            select(Transaction).where(Transaction.razorpay_order_id == order)
        ).scalar_one()
        assert float(txn.commission_rate) == 15.0
        assert float(txn.commission_amount) == 150.0  # 15% of 1000
    finally:
        db.close()
