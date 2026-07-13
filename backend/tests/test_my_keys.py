"""Step 6 — GET /buyer/my-keys (only the authenticated buyer's own keys)."""

from __future__ import annotations

import uuid
from decimal import Decimal

from sqlalchemy import select

from app.core.database import SessionLocal
from app.core.security import hash_password
from app.models.encrypted_file import EncryptedFile
from app.models.license_key import KeyStatus, LicenseKey
from app.models.user import User, UserRole
from app.services import key_service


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


def _seed_file():
    db = SessionLocal()
    try:
        seller = User(email=f"s_{uuid.uuid4().hex}@ex.com", password_hash=hash_password("xxxxxxxxxx"), role=UserRole.seller)
        db.add(seller)
        db.flush()
        ef = EncryptedFile(seller_id=seller.id, title="t", storage_key="k", file_hash_sha256="h", price=Decimal("1.00"))
        db.add(ef)
        db.commit()
        return ef.id
    finally:
        db.close()


def _mint_key(buyer_id, file_id):
    db = SessionLocal()
    try:
        key = LicenseKey(
            key_string=key_service.generate_unique_key_string(db),
            file_id=file_id,
            buyer_id=buyer_id,
            uses_remaining=3,
            status=KeyStatus.active,
        )
        db.add(key)
        db.commit()
        return key.key_string
    finally:
        db.close()


def test_my_keys_returns_only_own(client):
    headers_a, uid_a = _register_buyer(client)
    _headers_b, uid_b = _register_buyer(client)
    fid = _seed_file()
    ks_a1 = _mint_key(uid_a, fid)
    ks_a2 = _mint_key(uid_a, fid)
    ks_b = _mint_key(uid_b, fid)

    r = client.get("/buyer/my-keys", headers=headers_a)
    assert r.status_code == 200
    keys = r.json()
    strings = {k["key_string"] for k in keys}
    assert strings == {ks_a1, ks_a2}
    assert ks_b not in strings
    assert all(
        set(k) == {"key_string", "file_id", "uses_remaining", "status", "issued_at"}
        for k in keys
    )


def test_my_keys_requires_auth(client):
    r = client.get("/buyer/my-keys")
    assert r.status_code == 401
