"""Step 5 — POST /payment/webhook (signature, capture, idempotency)."""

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


def _seed_transaction():
    db = SessionLocal()
    try:
        seller = User(
            email=f"s_{uuid.uuid4().hex}@ex.com",
            password_hash=hash_password("xxxxxxxxxx"),
            role=UserRole.seller,
        )
        buyer = User(
            email=f"b_{uuid.uuid4().hex}@ex.com",
            password_hash=hash_password("xxxxxxxxxx"),
            role=UserRole.buyer,
        )
        db.add_all([seller, buyer])
        db.flush()
        ef = EncryptedFile(
            seller_id=seller.id,
            title="t",
            storage_key="k",
            file_hash_sha256="h",
            price=Decimal("9.99"),
        )
        db.add(ef)
        db.flush()
        order_id = f"order_{uuid.uuid4().hex[:16]}"
        txn = Transaction(
            buyer_id=buyer.id,
            file_id=ef.id,
            amount=Decimal("9.99"),
            status=TransactionStatus.created,
            razorpay_order_id=order_id,
        )
        db.add(txn)
        db.commit()
        return {"order_id": order_id, "txn_id": txn.id}
    finally:
        db.close()


def _payload(order_id, event="payment.captured", payment_id=None):
    return {
        "event": event,
        "payload": {
            "payment": {
                "entity": {
                    "id": payment_id or f"pay_{uuid.uuid4().hex[:14]}",
                    "order_id": order_id,
                    "amount": 999,
                    "status": "captured",
                }
            }
        },
    }


def _sign(raw: bytes) -> str:
    return hmac.new(
        settings.RAZORPAY_WEBHOOK_SECRET.encode(), raw, hashlib.sha256
    ).hexdigest()


def _txn_and_key_count(txn_id):
    db = SessionLocal()
    try:
        txn = db.get(Transaction, txn_id)
        n = db.execute(
            select(func.count())
            .select_from(LicenseKey)
            .where(LicenseKey.buyer_id == txn.buyer_id, LicenseKey.file_id == txn.file_id)
        ).scalar_one()
        return txn, n
    finally:
        db.close()


def test_webhook_missing_signature_rejected_no_writes(client):
    s = _seed_transaction()
    raw = json.dumps(_payload(s["order_id"])).encode()
    r = client.post("/payment/webhook", content=raw)  # no signature header
    assert r.status_code == 400
    txn, n = _txn_and_key_count(s["txn_id"])
    assert txn.status == TransactionStatus.created
    assert n == 0


def test_webhook_tampered_signature_rejected(client):
    s = _seed_transaction()
    raw = json.dumps(_payload(s["order_id"])).encode()
    r = client.post(
        "/payment/webhook", content=raw, headers={"X-Razorpay-Signature": "deadbeef"}
    )
    assert r.status_code == 400
    txn, n = _txn_and_key_count(s["txn_id"])
    assert txn.status == TransactionStatus.created
    assert n == 0


def test_webhook_valid_capture_marks_paid_and_mints_one_key(client):
    s = _seed_transaction()
    raw = json.dumps(_payload(s["order_id"], payment_id="pay_known123")).encode()
    r = client.post(
        "/payment/webhook", content=raw, headers={"X-Razorpay-Signature": _sign(raw)}
    )
    assert r.status_code == 200, r.text
    txn, n = _txn_and_key_count(s["txn_id"])
    assert txn.status == TransactionStatus.paid
    assert txn.razorpay_payment_id == "pay_known123"
    assert n == 1
    assert txn.license_key_id is not None


def test_webhook_replay_is_idempotent(client):
    s = _seed_transaction()
    raw = json.dumps(_payload(s["order_id"])).encode()
    sig = _sign(raw)
    assert (
        client.post(
            "/payment/webhook", content=raw, headers={"X-Razorpay-Signature": sig}
        ).status_code
        == 200
    )
    assert (
        client.post(
            "/payment/webhook", content=raw, headers={"X-Razorpay-Signature": sig}
        ).status_code
        == 200
    )
    txn, n = _txn_and_key_count(s["txn_id"])
    assert txn.status == TransactionStatus.paid
    assert n == 1  # still exactly one, not two


def test_webhook_unknown_event_no_state_change(client):
    s = _seed_transaction()
    raw = json.dumps(_payload(s["order_id"], event="payment.failed")).encode()
    r = client.post(
        "/payment/webhook", content=raw, headers={"X-Razorpay-Signature": _sign(raw)}
    )
    assert r.status_code == 200
    txn, n = _txn_and_key_count(s["txn_id"])
    assert txn.status == TransactionStatus.created
    assert n == 0
