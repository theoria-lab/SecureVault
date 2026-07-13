"""§9 Step 8 — fraud-detection stub (detection-only, non-blocking)."""
from __future__ import annotations

import uuid
from decimal import Decimal

from app.core.config import settings
from app.core.database import SessionLocal
from app.core.security import hash_password
from app.models.audit_log import AuditAction, AuditLog, AuditResult
from app.models.encrypted_file import EncryptedFile
from app.models.license_key import KeyStatus, LicenseKey
from app.models.user import User, UserRole
from app.services import fraud_service, key_service

HWID = "a" * 40


def _make_key(*, uses_remaining=3, hwid_hash=None):
    db = SessionLocal()
    try:
        seller = User(email=f"s_{uuid.uuid4().hex}@ex.com", password_hash=hash_password("xxxxxxxxxx"), role=UserRole.seller)
        buyer = User(email=f"b_{uuid.uuid4().hex}@ex.com", password_hash=hash_password("xxxxxxxxxx"), role=UserRole.buyer)
        db.add_all([seller, buyer])
        db.flush()
        ef = EncryptedFile(seller_id=seller.id, title="t", storage_key="k", file_hash_sha256="h", price=Decimal("1.00"))
        db.add(ef)
        db.flush()
        key = LicenseKey(
            key_string=key_service.generate_unique_key_string(db),
            file_id=ef.id,
            buyer_id=buyer.id,
            hwid_hash=hwid_hash,
            uses_remaining=uses_remaining,
            status=KeyStatus.active,
        )
        db.add(key)
        db.commit()
        return {"key_id": key.id, "key_string": key.key_string, "file_id": ef.id}
    finally:
        db.close()


def _add_audit_ips(key_id, ips):
    db = SessionLocal()
    try:
        for ip in ips:
            db.add(
                AuditLog(
                    license_key_id=key_id,
                    attempted_key_string=None,
                    ip_address=ip,
                    hwid_hash=None,
                    action=AuditAction.verify_attempt,
                    result=AuditResult.success,
                )
            )
        db.commit()
    finally:
        db.close()


def test_flag_true_at_threshold_distinct_ips():
    k = _make_key()
    _add_audit_ips(k["key_id"], [f"10.0.0.{i}" for i in range(1, settings.FRAUD_DISTINCT_IP_THRESHOLD + 1)])
    db = SessionLocal()
    try:
        assert fraud_service.flag_if_suspicious(db, k["key_id"], "10.0.0.250") is True
    finally:
        db.close()


def test_flag_false_below_threshold():
    k = _make_key()
    _add_audit_ips(k["key_id"], [f"10.1.0.{i}" for i in range(1, settings.FRAUD_DISTINCT_IP_THRESHOLD - 1)])
    db = SessionLocal()
    try:
        assert fraud_service.flag_if_suspicious(db, k["key_id"], "10.1.0.250") is False
    finally:
        db.close()


def test_does_not_raise_on_nonexistent_key():
    db = SessionLocal()
    try:
        assert fraud_service.flag_if_suspicious(db, uuid.uuid4(), "10.2.0.1") is False
    finally:
        db.close()


def test_does_not_raise_on_none_key():
    db = SessionLocal()
    try:
        assert fraud_service.flag_if_suspicious(db, None, "10.2.0.1") is False
    finally:
        db.close()


def test_detection_only_does_not_change_verify(client):
    # Pre-seed threshold distinct-IP rows so the NEXT verify trips the flag.
    k = _make_key(uses_remaining=3, hwid_hash=None)
    _add_audit_ips(k["key_id"], [f"10.5.0.{i}" for i in range(1, settings.FRAUD_DISTINCT_IP_THRESHOLD + 1)])
    db = SessionLocal()
    try:
        res = key_service.verify_license_key(
            db,
            key_string=k["key_string"],
            file_id=k["file_id"],
            hwid_hash=HWID,
            ip_address="10.5.0.250",
        )
    finally:
        db.close()
    # Flag fires (threshold+1 distinct IPs incl. this attempt) but verify is UNAFFECTED.
    assert res.ok is True
    assert res.http_status == 200
    assert res.decrypt_token is not None
    assert res.uses_remaining == 2
