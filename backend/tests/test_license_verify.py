"""§5 verify/confirm branches: success, invalid, hwid mismatch, exhausted,
revoked, first-use bind, expired token, double-confirm, unknown token."""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal

from sqlalchemy import func, select

from app.core.database import SessionLocal
from app.core.security import hash_password
from app.models.audit_log import AuditLog
from app.models.decrypt_token import DecryptToken
from app.models.encrypted_file import EncryptedFile
from app.models.license_key import KeyStatus, LicenseKey
from app.models.user import User, UserRole
from app.services import key_service

HWID = "a" * 40


def _mk(*, uses_remaining=3, status=KeyStatus.active, hwid_hash=None):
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
            price=Decimal("1.00"),
        )
        db.add(ef)
        db.flush()
        key = LicenseKey(
            key_string=key_service.generate_unique_key_string(db),
            file_id=ef.id,
            buyer_id=buyer.id,
            hwid_hash=hwid_hash,
            uses_remaining=uses_remaining,
            status=status,
        )
        db.add(key)
        db.commit()
        return {
            "key_string": key.key_string,
            "file_id": str(ef.id),
            "passkey": ef.encryption_passkey,
            "key_id": key.id,
        }
    finally:
        db.close()


def test_verify_success_returns_passkey_decrements_and_confirm(client):
    s = _mk(uses_remaining=3)
    r = client.post(
        "/license/verify",
        json={"key_string": s["key_string"], "file_id": s["file_id"], "hwid_hash": HWID},
    )
    assert r.status_code == 200, r.text
    body = r.json()
    assert set(body) == {
        "decrypt_token",
        "decryption_key_material",
        "expires_at",
        "uses_remaining",
    }
    assert body["decryption_key_material"] == s["passkey"]
    assert body["uses_remaining"] == 2
    r2 = client.post(
        "/license/confirm-decrypt", json={"decrypt_token": body["decrypt_token"]}
    )
    assert r2.status_code == 200
    assert r2.json() == {"status": "confirmed"}


def test_verify_invalid_key_logs_attempt(client):
    bad = "SV-ZZZZ-ZZZZ-ZZZZ-" + uuid.uuid4().hex[:4].upper()
    r = client.post(
        "/license/verify",
        json={"key_string": bad, "file_id": str(uuid.uuid4()), "hwid_hash": HWID},
    )
    assert r.status_code == 404
    assert r.json()["error_code"] == "INVALID_KEY"
    db = SessionLocal()
    try:
        cnt = db.execute(
            select(func.count())
            .select_from(AuditLog)
            .where(AuditLog.attempted_key_string == bad)
        ).scalar_one()
        assert cnt == 1
    finally:
        db.close()


def test_verify_hwid_mismatch_does_not_decrement(client):
    s = _mk(uses_remaining=3, hwid_hash="b" * 40)
    r = client.post(
        "/license/verify",
        json={"key_string": s["key_string"], "file_id": s["file_id"], "hwid_hash": HWID},
    )
    assert r.status_code == 403
    assert r.json()["error_code"] == "HWID_MISMATCH"
    db = SessionLocal()
    try:
        assert db.get(LicenseKey, s["key_id"]).uses_remaining == 3
    finally:
        db.close()


def test_verify_exhausted(client):
    s = _mk(uses_remaining=0, status=KeyStatus.exhausted, hwid_hash=HWID)
    r = client.post(
        "/license/verify",
        json={"key_string": s["key_string"], "file_id": s["file_id"], "hwid_hash": HWID},
    )
    assert r.status_code == 403
    assert r.json()["error_code"] == "USES_EXHAUSTED"


def test_verify_revoked(client):
    s = _mk(uses_remaining=3, status=KeyStatus.revoked, hwid_hash=HWID)
    r = client.post(
        "/license/verify",
        json={"key_string": s["key_string"], "file_id": s["file_id"], "hwid_hash": HWID},
    )
    assert r.status_code == 403
    assert r.json()["error_code"] == "KEY_REVOKED"


def test_first_use_binds_hwid_then_rejects_other_device(client):
    s = _mk(uses_remaining=3, hwid_hash=None)
    assert (
        client.post(
            "/license/verify",
            json={
                "key_string": s["key_string"],
                "file_id": s["file_id"],
                "hwid_hash": HWID,
            },
        ).status_code
        == 200
    )
    r2 = client.post(
        "/license/verify",
        json={"key_string": s["key_string"], "file_id": s["file_id"], "hwid_hash": "c" * 40},
    )
    assert r2.status_code == 403
    assert r2.json()["error_code"] == "HWID_MISMATCH"


def test_confirm_expired_token(client):
    s = _mk(uses_remaining=3, hwid_hash=HWID)
    db = SessionLocal()
    try:
        tok = DecryptToken(
            license_key_id=s["key_id"],
            expires_at=datetime.now(timezone.utc) - timedelta(seconds=1),
            consumed=False,
        )
        db.add(tok)
        db.commit()
        tok_id = str(tok.id)
    finally:
        db.close()
    r = client.post("/license/confirm-decrypt", json={"decrypt_token": tok_id})
    assert r.status_code == 410
    assert r.json()["error_code"] == "TOKEN_EXPIRED"


def test_double_confirm_rejected(client):
    s = _mk(uses_remaining=3, hwid_hash=HWID)
    tok = client.post(
        "/license/verify",
        json={"key_string": s["key_string"], "file_id": s["file_id"], "hwid_hash": HWID},
    ).json()["decrypt_token"]
    assert (
        client.post("/license/confirm-decrypt", json={"decrypt_token": tok}).status_code
        == 200
    )
    r2 = client.post("/license/confirm-decrypt", json={"decrypt_token": tok})
    assert r2.status_code == 410
    assert r2.json()["error_code"] == "TOKEN_EXPIRED"


def test_confirm_unknown_token(client):
    r = client.post(
        "/license/confirm-decrypt", json={"decrypt_token": str(uuid.uuid4())}
    )
    assert r.status_code == 410
    assert r.json()["error_code"] == "TOKEN_EXPIRED"




def test_verify_file_id_mismatch_rejected(client):
    # A valid key/hwid but the WRONG file_id must be indistinguishable from a
    # non-existent key: 404 INVALID_KEY with the same message, and no use spent.
    s = _mk(uses_remaining=3, hwid_hash=HWID)
    r = client.post(
        "/license/verify",
        json={
            "key_string": s["key_string"],
            "file_id": str(uuid.uuid4()),  # not this key's file
            "hwid_hash": HWID,
        },
    )
    assert r.status_code == 404
    assert r.json()["error_code"] == "INVALID_KEY"
    assert r.json()["message"] == "No license matches that key."
    db = SessionLocal()
    try:
        assert db.get(LicenseKey, s["key_id"]).uses_remaining == 3  # not decremented
        cnt = db.execute(
            select(func.count())
            .select_from(AuditLog)
            .where(AuditLog.attempted_key_string == s["key_string"])
        ).scalar_one()
        assert cnt == 1  # exactly one invalid_key audit row written
    finally:
        db.close()