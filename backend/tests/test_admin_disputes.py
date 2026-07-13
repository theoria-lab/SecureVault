"""§13.4 admin dispute lookup: access control + complete, time-ordered trail."""

from __future__ import annotations

import uuid
from decimal import Decimal

from app.core.database import SessionLocal
from app.core.security import create_access_token, hash_password
from app.models.encrypted_file import EncryptedFile
from app.models.license_key import KeyStatus, LicenseKey
from app.models.user import User, UserRole
from app.services.key_service import generate_unique_key_string

HWID = "a" * 40


def _seed_key(*, uses_remaining=3, status=KeyStatus.active, hwid_hash=None):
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
            key_string=generate_unique_key_string(db),
            file_id=ef.id,
            buyer_id=buyer.id,
            hwid_hash=hwid_hash,
            uses_remaining=uses_remaining,
            status=status,
        )
        db.add(key)
        db.commit()
        return {"key_string": key.key_string, "file_id": str(ef.id), "key_id": key.id}
    finally:
        db.close()


def _admin_headers():
    db = SessionLocal()
    try:
        admin = User(
            email=f"admin_{uuid.uuid4().hex}@ex.com",
            password_hash=hash_password("xxxxxxxxxx"),
            role=UserRole.admin,
        )
        db.add(admin)
        db.commit()
        db.refresh(admin)
        admin_id = admin.id
    finally:
        db.close()
    token = create_access_token(subject=admin_id, role=UserRole.admin)
    return {"Authorization": f"Bearer {token}"}


def _buyer_headers(client):
    email = f"buyer_{uuid.uuid4().hex}@example.com"
    r = client.post("/auth/register", json={"email": email, "password": "Sup3rSecret!"})
    assert r.status_code == 201, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_non_admin_gets_403(client):
    s = _seed_key()
    r = client.get(f"/admin/disputes/{s['key_string']}", headers=_buyer_headers(client))
    assert r.status_code == 403
    assert r.json()["error_code"] == "UNAUTHORIZED"


def test_no_token_gets_401(client):
    s = _seed_key()
    r = client.get(f"/admin/disputes/{s['key_string']}")
    assert r.status_code == 401
    assert r.json()["error_code"] == "UNAUTHORIZED"


def test_admin_complete_time_ordered_trail(client):
    s = _seed_key(uses_remaining=2, hwid_hash=None)
    v1 = client.post(
        "/license/verify",
        json={"key_string": s["key_string"], "file_id": s["file_id"], "hwid_hash": HWID},
    )
    assert v1.status_code == 200, v1.text
    tok = v1.json()["decrypt_token"]
    assert (
        client.post("/license/confirm-decrypt", json={"decrypt_token": tok}).status_code
        == 200
    )
    assert (
        client.post(
            "/license/verify",
            json={
                "key_string": s["key_string"],
                "file_id": s["file_id"],
                "hwid_hash": "b" * 40,
            },
        ).status_code
        == 403
    )
    assert (
        client.post(
            "/license/verify",
            json={
                "key_string": s["key_string"],
                "file_id": str(uuid.uuid4()),
                "hwid_hash": HWID,
            },
        ).status_code
        == 404
    )

    r = client.get(f"/admin/disputes/{s['key_string']}", headers=_admin_headers())
    assert r.status_code == 200
    trail = r.json()
    assert len(trail) == 4  # success, decrypt_confirmed, hwid_mismatch, invalid_key(file_id)
    results = [row["result"] for row in trail]
    actions = [row["action"] for row in trail]
    assert results.count("success") >= 1
    assert "hwid_mismatch" in results
    assert "invalid_key" in results
    assert "decrypt_confirmed" in actions
    assert all(
        set(row) == {"id", "ip_address", "hwid_hash", "action", "result", "created_at"}
        for row in trail
    )
    times = [row["created_at"] for row in trail]
    assert times == sorted(times)


def test_admin_key_with_zero_history_returns_empty(client):
    s = _seed_key()
    r = client.get(f"/admin/disputes/{s['key_string']}", headers=_admin_headers())
    assert r.status_code == 200
    assert r.json() == []


def test_admin_nonexistent_keystring_returns_404(client):
    r = client.get("/admin/disputes/SV-NOPE-NOPE-NOPE-NOPE", headers=_admin_headers())
    assert r.status_code == 404
    assert r.json()["error_code"] == "INVALID_KEY"


def test_admin_attempted_only_keystring_returns_404(client):
    garbage = "SV-9999-9999-9999-" + uuid.uuid4().hex[:4].upper()
    assert (
        client.post(
            "/license/verify",
            json={
                "key_string": garbage,
                "file_id": str(uuid.uuid4()),
                "hwid_hash": HWID,
            },
        ).status_code
        == 404
    )
    r = client.get(f"/admin/disputes/{garbage}", headers=_admin_headers())
    assert r.status_code == 404
    assert r.json()["error_code"] == "INVALID_KEY"
