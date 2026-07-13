"""§13.4 admin-hardening: TOTP, short admin sessions, stricter rate limit, IP allowlist, admin action log."""

from __future__ import annotations

import uuid
from decimal import Decimal

import pyotp
from sqlalchemy import select

from app.core.config import settings
from app.core.database import SessionLocal
from app.core.security import (
    ACCESS_TOKEN_TYPE,
    create_access_token,
    decode_token,
    hash_password,
)
from app.models.admin_action_log import AdminActionLog
from app.models.encrypted_file import EncryptedFile
from app.models.license_key import KeyStatus, LicenseKey
from app.models.user import User, UserRole
from app.services.key_service import generate_unique_key_string

ADMIN_PW = "AdminPass123!"


def _make_admin(with_totp=True):
    secret = pyotp.random_base32() if with_totp else None
    db = SessionLocal()
    try:
        admin = User(
            email=f"admin_{uuid.uuid4().hex}@ex.com",
            password_hash=hash_password(ADMIN_PW),
            role=UserRole.admin,
            totp_secret=secret,
        )
        db.add(admin)
        db.commit()
        db.refresh(admin)
        return {"email": admin.email, "id": admin.id, "secret": secret}
    finally:
        db.close()


def _totp(secret):
    return pyotp.TOTP(secret).now()


def _admin_token_headers(admin_id):
    return {
        "Authorization": f"Bearer {create_access_token(subject=admin_id, role=UserRole.admin)}"
    }


def _seed_key():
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
            hwid_hash=None,
            uses_remaining=3,
            status=KeyStatus.active,
        )
        db.add(key)
        db.commit()
        return key.key_string
    finally:
        db.close()


def test_admin_login_without_totp_rejected(client):
    a = _make_admin()
    r = client.post("/auth/login", json={"email": a["email"], "password": ADMIN_PW})
    assert r.status_code == 401
    assert r.json()["error_code"] == "UNAUTHORIZED"
    assert r.json()["message"] == "Invalid email or password."


def test_admin_login_wrong_totp_rejected(client):
    a = _make_admin()
    r = client.post(
        "/auth/login",
        json={"email": a["email"], "password": ADMIN_PW, "totp_code": "000000"},
    )
    assert r.status_code == 401
    assert r.json()["message"] == "Invalid email or password."


def test_admin_login_correct_totp_succeeds(client):
    a = _make_admin()
    r = client.post(
        "/auth/login",
        json={"email": a["email"], "password": ADMIN_PW, "totp_code": _totp(a["secret"])},
    )
    assert r.status_code == 200, r.text
    assert r.json()["access_token"]


def test_admin_without_totp_secret_cannot_login(client):
    a = _make_admin(with_totp=False)
    r = client.post(
        "/auth/login",
        json={"email": a["email"], "password": ADMIN_PW, "totp_code": "123456"},
    )
    assert r.status_code == 401


def test_admin_access_token_has_shorter_ttl(client):
    a = _make_admin()
    r = client.post(
        "/auth/login",
        json={"email": a["email"], "password": ADMIN_PW, "totp_code": _totp(a["secret"])},
    )
    assert r.status_code == 200
    body = r.json()
    assert body["expires_in"] == settings.ADMIN_ACCESS_TOKEN_EXPIRE_MINUTES * 60
    payload = decode_token(body["access_token"], ACCESS_TOKEN_TYPE)
    assert payload["exp"] - payload["iat"] == settings.ADMIN_ACCESS_TOKEN_EXPIRE_MINUTES * 60


def test_admin_login_sets_no_refresh_cookie(client):
    a = _make_admin()
    r = client.post(
        "/auth/login",
        json={"email": a["email"], "password": ADMIN_PW, "totp_code": _totp(a["secret"])},
    )
    assert r.status_code == 200
    assert settings.REFRESH_COOKIE_NAME not in r.cookies


def test_non_admin_login_still_sets_refresh_cookie(client):
    email = f"buyer_{uuid.uuid4().hex}@example.com"
    assert (
        client.post(
            "/auth/register", json={"email": email, "password": "Sup3rSecret!"}
        ).status_code
        == 201
    )
    r = client.post("/auth/login", json={"email": email, "password": "Sup3rSecret!"})
    assert r.status_code == 200
    assert settings.REFRESH_COOKIE_NAME in r.cookies
    assert r.json()["expires_in"] == settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60


def test_admin_login_rate_limited_after_three(client):
    a = _make_admin()
    for _ in range(settings.ADMIN_LOGIN_RATE_LIMIT_MAX_ATTEMPTS):
        assert (
            client.post(
                "/auth/login", json={"email": a["email"], "password": ADMIN_PW}
            ).status_code
            == 401
        )
    r = client.post(
        "/auth/login",
        json={"email": a["email"], "password": ADMIN_PW, "totp_code": _totp(a["secret"])},
    )
    assert r.status_code == 429
    assert r.json()["error_code"] == "RATE_LIMITED"


def test_non_admin_not_affected_by_admin_rate_limit(client):
    a = _make_admin()
    for _ in range(settings.ADMIN_LOGIN_RATE_LIMIT_MAX_ATTEMPTS + 1):
        client.post("/auth/login", json={"email": a["email"], "password": ADMIN_PW})
    email = f"buyer_{uuid.uuid4().hex}@example.com"
    assert (
        client.post(
            "/auth/register", json={"email": email, "password": "Sup3rSecret!"}
        ).status_code
        == 201
    )
    r = client.post("/auth/login", json={"email": email, "password": "Sup3rSecret!"})
    assert r.status_code == 200


def test_admin_login_writes_one_admin_action_log(client):
    a = _make_admin()
    r = client.post(
        "/auth/login",
        json={"email": a["email"], "password": ADMIN_PW, "totp_code": _totp(a["secret"])},
    )
    assert r.status_code == 200
    db = SessionLocal()
    try:
        rows = db.execute(
            select(AdminActionLog).where(AdminActionLog.admin_user_id == a["id"])
        ).scalars().all()
        assert len(rows) == 1
        assert rows[0].action == "admin_login"
        assert rows[0].target is None
    finally:
        db.close()


def test_dispute_lookup_writes_one_admin_action_log(client):
    a = _make_admin()
    ks = _seed_key()
    r = client.get(f"/admin/disputes/{ks}", headers=_admin_token_headers(a["id"]))
    assert r.status_code == 200
    db = SessionLocal()
    try:
        rows = db.execute(
            select(AdminActionLog).where(AdminActionLog.admin_user_id == a["id"])
        ).scalars().all()
        assert len(rows) == 1
        assert rows[0].action == "dispute_lookup"
        assert rows[0].target == ks
    finally:
        db.close()


def test_admin_ip_allowlist_unset_is_noop(client):
    a = _make_admin()
    ks = _seed_key()
    r = client.get(f"/admin/disputes/{ks}", headers=_admin_token_headers(a["id"]))
    assert r.status_code == 200


def test_admin_ip_allowlist_blocks_when_set(client, monkeypatch):
    a = _make_admin()
    ks = _seed_key()
    monkeypatch.setattr(settings, "ADMIN_IP_ALLOWLIST", "10.0.0.0/8")
    r = client.get(f"/admin/disputes/{ks}", headers=_admin_token_headers(a["id"]))
    assert r.status_code == 403
