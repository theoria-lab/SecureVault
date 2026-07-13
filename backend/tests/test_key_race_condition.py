"""§6 race condition: 20 concurrent verifies vs a 1-use key -> exactly one succeeds.

Runs against real Postgres (each thread uses its own session/transaction);
meaningless on SQLite per §6. The SELECT ... FOR UPDATE row lock in
key_service.verify_license_key is what serializes the concurrent attempts.
"""

from __future__ import annotations

import threading
import uuid
from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal

from sqlalchemy import func, select

from app.core.database import SessionLocal
from app.core.security import hash_password
from app.models.decrypt_token import DecryptToken
from app.models.encrypted_file import EncryptedFile
from app.models.license_key import KeyStatus, LicenseKey
from app.models.user import User, UserRole
from app.services import key_service

N = 20
HWID = "a" * 40


def _setup_single_use_key():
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
            title="race",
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
            hwid_hash=None,
            uses_remaining=1,
            status=KeyStatus.active,
        )
        db.add(key)
        db.commit()
        return key.key_string, ef.id, key.id
    finally:
        db.close()


def test_concurrent_verify_single_use_key_only_one_succeeds():
    key_string, file_id, key_id = _setup_single_use_key()
    barrier = threading.Barrier(N)

    def worker(_):
        barrier.wait(timeout=30)
        db = SessionLocal()
        try:
            return key_service.verify_license_key(
                db,
                key_string=key_string,
                file_id=file_id,
                hwid_hash=HWID,
                ip_address="127.0.0.1",
            )
        finally:
            db.close()

    with ThreadPoolExecutor(max_workers=N) as ex:
        outcomes = list(ex.map(worker, range(N)))

    successes = [o for o in outcomes if o.ok]
    failures = [o for o in outcomes if not o.ok]
    assert len(successes) == 1, f"expected exactly 1 success, got {len(successes)}"
    assert all(o.error_code == "USES_EXHAUSTED" for o in failures), {
        o.error_code for o in failures
    }

    db = SessionLocal()
    try:
        key = db.get(LicenseKey, key_id)
        assert key.uses_remaining == 0
        assert key.status == KeyStatus.exhausted
        token_count = db.execute(
            select(func.count())
            .select_from(DecryptToken)
            .where(DecryptToken.license_key_id == key_id)
        ).scalar_one()
        assert token_count == 1, f"expected exactly 1 decrypt_token, got {token_count}"
    finally:
        db.close()
