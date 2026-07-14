"""Seed one seller, one buyer, one file listing, and one license key for local dev.

Idempotent: safe to re-run. Run inside the container:
    docker-compose exec api python -m scripts.seed_dev_data
"""

from __future__ import annotations

import sys
from decimal import Decimal
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import pyotp  # noqa: E402
from sqlalchemy import select  # noqa: E402

from app.core.database import SessionLocal  # noqa: E402
from app.core.security import hash_password  # noqa: E402
from app.models.encrypted_file import EncryptedFile  # noqa: E402
from app.models.license_key import KeyStatus, LicenseKey  # noqa: E402
from app.models.user import User, UserRole  # noqa: E402
from app.services.key_service import generate_unique_key_string  # noqa: E402

SELLER_EMAIL = "seller@securevault.dev"
BUYER_EMAIL = "buyer@securevault.dev"
ADMIN_EMAIL = "theoria.labs@gmail.com"
FILE_TITLE = "Sample Protected File"
STORAGE_KEY = "dev/sample-protected-file.vault"
DECLARED_HASH = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"


def _get_or_create_user(db, email, role, password):
    user = db.execute(select(User).where(User.email == email)).scalar_one_or_none()
    if user is None:
        user = User(email=email, password_hash=hash_password(password), role=role)
        db.add(user)
        db.commit()
        db.refresh(user)
    return user


def _get_or_create_file(db, seller):
    ef = db.execute(
        select(EncryptedFile).where(
            EncryptedFile.seller_id == seller.id, EncryptedFile.title == FILE_TITLE
        )
    ).scalar_one_or_none()
    if ef is None:
        ef = EncryptedFile(
            seller_id=seller.id,
            title=FILE_TITLE,
            storage_key=STORAGE_KEY,
            file_hash_sha256=DECLARED_HASH,
            price=Decimal("9.99"),
        )
        db.add(ef)
        db.commit()
        db.refresh(ef)
    return ef


def _get_or_create_key(db, file, buyer):
    key = db.execute(
        select(LicenseKey).where(
            LicenseKey.file_id == file.id, LicenseKey.buyer_id == buyer.id
        )
    ).scalar_one_or_none()
    if key is None:
        key = LicenseKey(
            key_string=generate_unique_key_string(db),
            file_id=file.id,
            buyer_id=buyer.id,
            uses_remaining=file.default_uses_per_key,
            status=KeyStatus.active,
        )
        db.add(key)
        db.commit()
        db.refresh(key)
    return key


def main() -> None:
    db = SessionLocal()
    try:
        seller = _get_or_create_user(db, SELLER_EMAIL, UserRole.seller, "SellerPass123")
        buyer = _get_or_create_user(db, BUYER_EMAIL, UserRole.buyer, "BuyerPass123")
        admin = _get_or_create_user(db, ADMIN_EMAIL, UserRole.admin, "SecureVault@26")
        if admin.totp_secret is None:
            admin.totp_secret = pyotp.random_base32()
            db.commit()
            db.refresh(admin)
        admin_totp_uri = pyotp.TOTP(admin.totp_secret).provisioning_uri(
            name=admin.email, issuer_name="SecureVault"
        )
        file = _get_or_create_file(db, seller)
        key = _get_or_create_key(db, file, buyer)
        print("=== SecureVault seed complete ===")
        print(f"seller: id={seller.id} email={seller.email} role={seller.role.value}")
        print(f"buyer:  id={buyer.id} email={buyer.email} role={buyer.role.value}")
        print(f"admin:  id={admin.id} email={admin.email} role={admin.role.value}")
        print("admin TOTP provisioning URI (scan into an authenticator app):")
        print(f"        {admin_totp_uri}")
        print(
            f"file:   id={file.id} title={file.title!r} price={file.price} "
            f"default_uses_per_key={file.default_uses_per_key} is_active={file.is_active}"
        )
        print(
            f"key:    id={key.id} key_string={key.key_string} "
            f"status={key.status.value} uses_remaining={key.uses_remaining}"
        )
    finally:
        db.close()


if __name__ == "__main__":
    main()
