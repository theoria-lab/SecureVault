"""Tests for key_service (Step 2) — generation only."""

from __future__ import annotations

import re
import secrets as secrets_mod
import uuid
from decimal import Decimal

from app.services import key_service
from app.services.key_service import generate_key_string, generate_unique_key_string

_PATTERN = re.compile(r"^SV-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$")


def test_format_matches_spec():
    for _ in range(50):
        k = generate_key_string()
        assert _PATTERN.match(k), k
        assert len(k) == 22 and len(k) <= 48


def test_keys_are_unique_and_not_sequential():
    keys = [generate_key_string() for _ in range(1000)]
    assert len(set(keys)) > 990
    assert keys[0] != keys[1]


def test_uses_secrets_not_random(monkeypatch):
    calls = {"n": 0}
    real = secrets_mod.choice

    def spy(seq):
        calls["n"] += 1
        return real(seq)

    monkeypatch.setattr(key_service.secrets, "choice", spy)
    generate_key_string()
    assert calls["n"] == 16
    assert key_service.secrets is secrets_mod


def test_generate_unique_key_string_retries_on_collision(db_session, monkeypatch):
    from app.core.security import hash_password
    from app.models.encrypted_file import EncryptedFile
    from app.models.license_key import KeyStatus, LicenseKey
    from app.models.user import User, UserRole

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
    db_session.add_all([seller, buyer])
    db_session.flush()
    ef = EncryptedFile(
        seller_id=seller.id,
        title="t",
        storage_key="k",
        file_hash_sha256="h",
        price=Decimal("1.00"),
    )
    db_session.add(ef)
    db_session.flush()
    existing = "SV-AAAA-AAAA-AAAA-AAAA"
    db_session.add(
        LicenseKey(
            key_string=existing,
            file_id=ef.id,
            buyer_id=buyer.id,
            uses_remaining=3,
            status=KeyStatus.active,
        )
    )
    db_session.flush()

    seq = iter([existing, "SV-BBBB-BBBB-BBBB-BBBB"])
    monkeypatch.setattr(key_service, "generate_key_string", lambda: next(seq))
    assert generate_unique_key_string(db_session) == "SV-BBBB-BBBB-BBBB-BBBB"
