"""Step 6 — full end-to-end journey: browse -> purchase -> webhook -> my-keys."""

from __future__ import annotations

import hashlib
import hmac
import json
import uuid
from decimal import Decimal

from app.core.config import settings
from app.core.database import SessionLocal
from app.core.security import hash_password
from app.models.encrypted_file import EncryptedFile
from app.models.user import User, UserRole
from app.services import payment_service


def _seed_active_file(*, keys_remaining=5):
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
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def _sign(raw: bytes) -> str:
    return hmac.new(settings.RAZORPAY_WEBHOOK_SECRET.encode(), raw, hashlib.sha256).hexdigest()


def _capture(order_id):
    return {
        "event": "payment.captured",
        "payload": {"payment": {"entity": {
            "id": f"pay_{uuid.uuid4().hex[:12]}",
            "order_id": order_id,
            "amount": 999,
            "status": "captured",
        }}},
    }


def test_full_purchase_journey(client, monkeypatch):
    order = f"order_e2e_{uuid.uuid4().hex[:10]}"
    monkeypatch.setattr(payment_service, "create_order", lambda amount, receipt: order)
    fid = _seed_active_file(keys_remaining=5)

    # browse the listing
    assert client.get(f"/buyer/marketplace/{fid}").status_code == 200

    # purchase
    headers = _register_buyer(client)
    pr = client.post("/buyer/purchase", json={"file_id": fid}, headers=headers)
    assert pr.status_code == 200, pr.text

    # webhook capture
    raw = json.dumps(_capture(order)).encode()
    assert (
        client.post("/payment/webhook", content=raw, headers={"X-Razorpay-Signature": _sign(raw)}).status_code
        == 200
    )

    # my-keys shows exactly the new key
    mk = client.get("/buyer/my-keys", headers=headers)
    assert mk.status_code == 200
    keys = mk.json()
    assert len(keys) == 1
    assert keys[0]["file_id"] == fid
