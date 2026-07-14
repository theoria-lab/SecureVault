"""Step 6 — POST /seller/buy-pack (tiered packs) + key-pack/file webhook effects.

Covers the tiered key-pack catalog, that each tier grants exactly its credits on
capture (Starter=5, Value=12), that an unknown pack is rejected, and that a file
purchase still mints exactly one license key and consumes a seller credit.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import uuid
from decimal import Decimal

from sqlalchemy import func, select

from app.core.config import settings
from app.core.database import SessionLocal
from app.core.security import hash_password
from app.models.encrypted_file import EncryptedFile
from app.models.license_key import LicenseKey
from app.models.transaction import Transaction, TransactionStatus
from app.models.user import User, UserRole
from app.services import payment_service


def _register_user(client):
    email = f"u_{uuid.uuid4().hex}@example.com"
    r = client.post("/auth/register", json={"email": email, "password": "Sup3rSecret!"})
    assert r.status_code == 201
    db = SessionLocal()
    try:
        uid = db.execute(select(User.id).where(User.email == email)).scalar_one()
    finally:
        db.close()
    return {"Authorization": f"Bearer {r.json()['access_token']}"}, uid


def _sign(raw: bytes) -> str:
    return hmac.new(settings.RAZORPAY_WEBHOOK_SECRET.encode(), raw, hashlib.sha256).hexdigest()


def _capture(order_id):
    return {
        "event": "payment.captured",
        "payload": {"payment": {"entity": {
            "id": f"pay_{uuid.uuid4().hex[:12]}",
            "order_id": order_id,
            "status": "captured",
        }}},
    }


def test_key_packs_catalog_lists_both_tiers(client):
    r = client.get("/seller/key-packs")
    assert r.status_code == 200, r.text
    packs = {p["id"]: p for p in r.json()}
    assert packs["starter"]["credits"] == 5
    assert packs["starter"]["price"] == 299.0
    assert packs["value"]["credits"] == 12
    assert packs["value"]["price"] == 550.0


def test_buy_pack_unknown_pack_rejected(client):
    headers, _uid = _register_user(client)
    r = client.post("/seller/buy-pack", headers=headers, json={"pack_id": "nope"})
    assert r.status_code == 400
    assert r.json()["error_code"] == "VALIDATION_ERROR"


def test_buy_pack_creates_keypack_transaction(client, monkeypatch):
    order = f"order_pack_{uuid.uuid4().hex[:10]}"
    monkeypatch.setattr(payment_service, "create_order", lambda amount, receipt: order)
    headers, uid = _register_user(client)
    r = client.post("/seller/buy-pack", headers=headers, json={"pack_id": "starter"})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["razorpay_order_id"] == order
    assert body["amount"] == 299.0
    assert body["credits"] == 5
    assert body["pack_id"] == "starter"
    db = SessionLocal()
    try:
        txn = db.execute(
            select(Transaction).where(Transaction.razorpay_order_id == order)
        ).scalar_one()
        assert txn.file_id is None
        assert txn.buyer_id == uid
        assert txn.credits_granted == 5
        assert txn.status == TransactionStatus.created
    finally:
        db.close()


def _buy_and_capture(client, monkeypatch, pack_id):
    order = f"order_pack_{uuid.uuid4().hex[:10]}"
    monkeypatch.setattr(payment_service, "create_order", lambda amount, receipt: order)
    headers, uid = _register_user(client)
    assert (
        client.post("/seller/buy-pack", headers=headers, json={"pack_id": pack_id}).status_code
        == 200
    )
    raw = json.dumps(_capture(order)).encode()
    r = client.post("/payment/webhook", content=raw, headers={"X-Razorpay-Signature": _sign(raw)})
    assert r.status_code == 200
    return uid


def test_starter_pack_webhook_grants_5_credits(client, monkeypatch):
    uid = _buy_and_capture(client, monkeypatch, "starter")
    db = SessionLocal()
    try:
        assert db.get(User, uid).keys_remaining == 5
        n = db.execute(
            select(func.count()).select_from(LicenseKey).where(LicenseKey.buyer_id == uid)
        ).scalar_one()
        assert n == 0  # a pack tops up credits; it does not mint a license key
    finally:
        db.close()


def test_value_pack_webhook_grants_12_credits(client, monkeypatch):
    uid = _buy_and_capture(client, monkeypatch, "value")
    db = SessionLocal()
    try:
        assert db.get(User, uid).keys_remaining == 12
    finally:
        db.close()


def test_file_purchase_webhook_decrements_seller_credit(client):
    db = SessionLocal()
    try:
        seller = User(email=f"s_{uuid.uuid4().hex}@ex.com", password_hash=hash_password("xxxxxxxxxx"), role=UserRole.seller, keys_remaining=5)
        buyer = User(email=f"b_{uuid.uuid4().hex}@ex.com", password_hash=hash_password("xxxxxxxxxx"), role=UserRole.buyer)
        db.add_all([seller, buyer])
        db.flush()
        ef = EncryptedFile(seller_id=seller.id, title="t", storage_key="k", file_hash_sha256="h", price=Decimal("9.99"))
        db.add(ef)
        db.flush()
        order = f"order_file_{uuid.uuid4().hex[:10]}"
        txn = Transaction(buyer_id=buyer.id, file_id=ef.id, amount=Decimal("9.99"), status=TransactionStatus.created, razorpay_order_id=order)
        db.add(txn)
        db.commit()
        seller_id, buyer_id, file_id, txn_id = seller.id, buyer.id, ef.id, txn.id
    finally:
        db.close()

    raw = json.dumps(_capture(order)).encode()
    r = client.post("/payment/webhook", content=raw, headers={"X-Razorpay-Signature": _sign(raw)})
    assert r.status_code == 200
    db = SessionLocal()
    try:
        assert db.get(User, seller_id).keys_remaining == 4
        txn = db.get(Transaction, txn_id)
        assert txn.status == TransactionStatus.paid
        assert txn.license_key_id is not None
        n = db.execute(
            select(func.count())
            .select_from(LicenseKey)
            .where(LicenseKey.buyer_id == buyer_id, LicenseKey.file_id == file_id)
        ).scalar_one()
        assert n == 1
    finally:
        db.close()
