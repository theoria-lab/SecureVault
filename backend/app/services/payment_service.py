"""Razorpay payment integration (§9 Step 5).

- create_order: outbound Razorpay Orders API (amount in paise). Mocked in tests.
- verify_webhook_signature: HMAC-SHA256 over the RAW body with the webhook
  secret, constant-time compared. Never trust an unsigned/mismatched body.
- handle_payment_captured: idempotently marks a transaction paid and mints one
  license key (row-locked so duplicate webhook deliveries can't double-issue).

The license key is minted here via key_service.generate_unique_key_string()
(its public generation API) rather than adding a function to key_service.py,
which is a locked file once Step 3 was verified.
"""

from __future__ import annotations

import hashlib
import hmac

import razorpay
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import SessionLocal
from app.exceptions import APIException
from app.models.encrypted_file import EncryptedFile
from app.models.license_key import KeyStatus, LicenseKey
from app.models.transaction import Transaction, TransactionStatus
from app.models.user import User
from app.services import key_service


def _client() -> "razorpay.Client":
    return razorpay.Client(auth=(settings.RAZORPAY_KEY_ID, settings.RAZORPAY_KEY_SECRET))


def create_order(amount: int, receipt: str) -> str:
    """Create a Razorpay order (``amount`` in paise) and return its order id.

    If Razorpay keys aren't configured yet, fail with a clean, explicit 503
    instead of leaking a raw Razorpay client exception — so the UI can tell the
    user payments aren't set up rather than showing a generic 500.
    """
    if not settings.RAZORPAY_KEY_ID or not settings.RAZORPAY_KEY_SECRET:
        raise APIException(
            status_code=503,
            error_code="VALIDATION_ERROR",
            message="Payments are not configured yet. Add Razorpay API keys to enable checkout.",
        )
    order = _client().order.create(
        {
            "amount": int(amount),
            "currency": "INR",
            "receipt": receipt,
            "payment_capture": 1,
        }
    )
    return order["id"]


def verify_webhook_signature(raw_body: bytes, signature: str | None) -> bool:
    """Return True iff HMAC-SHA256(raw_body, WEBHOOK_SECRET) matches signature.

    Constant-time comparison; a missing signature is always rejected.
    """
    if not signature:
        return False
    expected = hmac.new(
        settings.RAZORPAY_WEBHOOK_SECRET.encode("utf-8"), raw_body, hashlib.sha256
    ).hexdigest()
    return hmac.compare_digest(expected, signature)


def handle_payment_captured(payload: dict) -> dict:
    """Idempotently process a ``payment.captured`` event.

    Row-locks the matching transaction so concurrent webhook re-deliveries
    serialize: the first marks it paid and mints exactly one license key; any
    later delivery sees status=paid and no-ops.
    """
    entity: dict = {}
    if isinstance(payload, dict):
        entity = payload.get("payload", {}).get("payment", {}).get("entity", {}) or {}
    order_id = entity.get("order_id")
    payment_id = entity.get("id")
    if not order_id:
        return {"status": "ignored"}

    db: Session = SessionLocal()
    try:
        txn = db.execute(
            select(Transaction)
            .where(Transaction.razorpay_order_id == order_id)
            .with_for_update()
        ).scalar_one_or_none()
        if txn is None:
            return {"status": "ignored"}  # unknown order — nothing to do
        if txn.status == TransactionStatus.paid:
            return {"status": "already_processed"}  # idempotent no-op

        txn.status = TransactionStatus.paid
        txn.razorpay_payment_id = payment_id

        if txn.file_id is None:
            # Key-pack purchase: top up the purchasing user's prepaid credit pool
            # by the credits persisted on the transaction at buy-pack time.
            buyer = db.execute(
                select(User).where(User.id == txn.buyer_id).with_for_update()
            ).scalar_one_or_none()
            if buyer is not None:
                buyer.keys_remaining += txn.credits_granted or 0
        else:
            # File purchase: mint one license key and consume 1 credit from the
            # file's seller (floor at 0 — defense in depth; pre-check gates it).
            file = db.get(EncryptedFile, txn.file_id)
            key = LicenseKey(
                key_string=key_service.generate_unique_key_string(db),
                file_id=txn.file_id,
                buyer_id=txn.buyer_id,
                uses_remaining=(
                    file.default_uses_per_key
                    if file is not None
                    else settings.DEFAULT_USES_PER_KEY
                ),
                status=KeyStatus.active,
            )
            db.add(key)
            db.flush()
            txn.license_key_id = key.id
            if file is not None:
                seller = db.execute(
                    select(User).where(User.id == file.seller_id).with_for_update()
                ).scalar_one_or_none()
                if seller is not None:
                    seller.keys_remaining = max(0, seller.keys_remaining - 1)

        db.commit()
        return {"status": "ok"}
    finally:
        db.close()
