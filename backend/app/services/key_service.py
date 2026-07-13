"""License-key generation.

Step 2 scope: GENERATION ONLY — no verification, HWID binding, or decrement
logic (those arrive in Step 3). Keys are cryptographically random via
``secrets`` (never ``random``/``uuid4``/sequential, per §2 and SECURITY.md) and
follow the §4 format ``SV-XXXX-XXXX-XXXX-XXXX``. ``generate_unique_key_string``
collision-checks against the DB before the caller inserts.
"""

from __future__ import annotations

import secrets
import string
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.audit_log import AuditAction, AuditLog, AuditResult
from app.models.decrypt_token import DecryptToken
from app.models.encrypted_file import EncryptedFile
from app.models.license_key import KeyStatus, LicenseKey
from app.services import fraud_service

_KEY_PREFIX = "SV"
_GROUP_COUNT = 4
_GROUP_LENGTH = 4
# Uppercase letters + digits, matching the §4 example "SV-7F2A-9K1D-3M8Q-XZ01".
_ALPHABET = string.ascii_uppercase + string.digits


def generate_key_string() -> str:
    """Return a random key string of the form ``SV-XXXX-XXXX-XXXX-XXXX``."""
    groups = [
        "".join(secrets.choice(_ALPHABET) for _ in range(_GROUP_LENGTH))
        for _ in range(_GROUP_COUNT)
    ]
    return f"{_KEY_PREFIX}-" + "-".join(groups)


def generate_unique_key_string(db: Session, max_attempts: int = 10) -> str:
    """Generate a key string that does not already exist in ``license_keys``.

    Collision is astronomically unlikely (36**16 keyspace) but checked anyway,
    as required by the spec, before the row is inserted.
    """
    for _ in range(max_attempts):
        candidate = generate_key_string()
        exists = db.execute(
            select(LicenseKey.id).where(LicenseKey.key_string == candidate)
        ).first()
        if exists is None:
            return candidate
    raise RuntimeError(
        "Failed to generate a unique key_string after "
        f"{max_attempts} attempts (unexpected; check the RNG)."
    )



# --- Step 3: verify / confirm decrypt flow (IMPLEMENTATION_PLAN.md §5) ---
DECRYPT_TOKEN_TTL_SECONDS = 30  # §4 / §11


@dataclass
class VerifyResult:
    ok: bool
    http_status: int = 200
    error_code: str | None = None
    message: str | None = None
    decrypt_token: uuid.UUID | None = None
    decryption_key_material: str | None = None
    expires_at: datetime | None = None
    uses_remaining: int | None = None


@dataclass
class ConfirmResult:
    ok: bool
    http_status: int = 200
    error_code: str | None = None
    message: str | None = None


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _record_audit(
    db,
    *,
    license_key_id,
    attempted_key_string,
    ip_address,
    hwid_hash,
    action,
    result,
):
    db.add(
        AuditLog(
            license_key_id=license_key_id,
            attempted_key_string=attempted_key_string,
            ip_address=ip_address,
            hwid_hash=hwid_hash,
            action=action,
            result=result,
        )
    )
    # §9 Step 8 fraud hook: after EVERY verify attempt's audit write (success or
    # failure), run detection. DETECTION ONLY — the result is ignored here and
    # never alters the verify outcome. Gated to verify_attempt so confirm_decrypt
    # is unchanged. Flushing makes this attempt's row visible to the distinct-IP
    # count; flag_if_suspicious is self-contained (savepoint + never raises).
    if action is AuditAction.verify_attempt:
        db.flush()
        fraud_service.flag_if_suspicious(db, license_key_id, ip_address)


def verify_license_key(
    db: Session, *, key_string: str, file_id, hwid_hash: str, ip_address: str
) -> VerifyResult:
    # §5 step 1 — row lock
    key = db.execute(
        select(LicenseKey).where(LicenseKey.key_string == key_string).with_for_update()
    ).scalar_one_or_none()

    # §5 step 2 — no row found
    if key is None:
        _record_audit(
            db,
            license_key_id=None,
            attempted_key_string=key_string,
            ip_address=ip_address,
            hwid_hash=hwid_hash,
            action=AuditAction.verify_attempt,
            result=AuditResult.invalid_key,
        )
        db.commit()
        return VerifyResult(
            ok=False,
            http_status=404,
            error_code="INVALID_KEY",
            message="No license matches that key.",
        )

    # §5 step 2b — the request's file_id must match the key's file. Return the
    # SAME 404 INVALID_KEY as "no row found" (identical message + status) so a
    # caller cannot distinguish a valid key_string with the wrong file_id from a
    # bogus key_string — otherwise valid keys could be used to enumerate file_ids.
    if key.file_id != file_id:
        _record_audit(
            db,
            license_key_id=None,
            attempted_key_string=key_string,
            ip_address=ip_address,
            hwid_hash=hwid_hash,
            action=AuditAction.verify_attempt,
            result=AuditResult.invalid_key,
        )
        db.commit()
        return VerifyResult(
            ok=False,
            http_status=404,
            error_code="INVALID_KEY",
            message="No license matches that key.",
        )

    # §5 step 3 — status != active
    if key.status is KeyStatus.revoked:
        _record_audit(
            db,
            license_key_id=key.id,
            attempted_key_string=None,
            ip_address=ip_address,
            hwid_hash=hwid_hash,
            action=AuditAction.verify_attempt,
            result=AuditResult.revoked,
        )
        db.commit()
        return VerifyResult(
            ok=False,
            http_status=403,
            error_code="KEY_REVOKED",
            message="This license key has been revoked.",
        )
    if key.status is KeyStatus.exhausted:
        _record_audit(
            db,
            license_key_id=key.id,
            attempted_key_string=None,
            ip_address=ip_address,
            hwid_hash=hwid_hash,
            action=AuditAction.verify_attempt,
            result=AuditResult.exhausted,
        )
        db.commit()
        return VerifyResult(
            ok=False,
            http_status=403,
            error_code="USES_EXHAUSTED",
            message="This license key has no uses remaining.",
        )

    # §5 step 4/5 — HWID bind-on-first-use, else mismatch (no decrement on mismatch)
    if key.hwid_hash is None:
        key.hwid_hash = hwid_hash
    elif key.hwid_hash != hwid_hash:
        _record_audit(
            db,
            license_key_id=key.id,
            attempted_key_string=None,
            ip_address=ip_address,
            hwid_hash=hwid_hash,
            action=AuditAction.verify_attempt,
            result=AuditResult.hwid_mismatch,
        )
        db.commit()
        return VerifyResult(
            ok=False,
            http_status=403,
            error_code="HWID_MISMATCH",
            message="This key is already bound to a different device.",
        )

    # §5 step 6 — defense in depth
    if key.uses_remaining <= 0:
        key.status = KeyStatus.exhausted
        _record_audit(
            db,
            license_key_id=key.id,
            attempted_key_string=None,
            ip_address=ip_address,
            hwid_hash=hwid_hash,
            action=AuditAction.verify_attempt,
            result=AuditResult.exhausted,
        )
        db.commit()
        return VerifyResult(
            ok=False,
            http_status=403,
            error_code="USES_EXHAUSTED",
            message="This license key has no uses remaining.",
        )

    # §5 step 7 — decrement
    key.uses_remaining -= 1
    key.last_used_at = _utcnow()
    if key.uses_remaining == 0:
        key.status = KeyStatus.exhausted

    # §5 step 8 — create decrypt token (30s TTL)
    token = DecryptToken(
        license_key_id=key.id,
        expires_at=_utcnow() + timedelta(seconds=DECRYPT_TOKEN_TTL_SECONDS),
        consumed=False,
    )
    db.add(token)
    db.flush()  # assign token.id

    # §5 step 9 — success audit
    _record_audit(
        db,
        license_key_id=key.id,
        attempted_key_string=None,
        ip_address=ip_address,
        hwid_hash=hwid_hash,
        action=AuditAction.verify_attempt,
        result=AuditResult.success,
    )

    # decryption_key_material = the KEY'S file passkey (§11.3); never from request file_id
    file = db.get(EncryptedFile, key.file_id)
    passkey = file.encryption_passkey if file is not None else None

    remaining, token_id, token_expires = (
        key.uses_remaining,
        token.id,
        token.expires_at,
    )
    db.commit()  # §5 step 10

    # §5 step 11
    return VerifyResult(
        ok=True,
        http_status=200,
        decrypt_token=token_id,
        decryption_key_material=passkey,
        expires_at=token_expires,
        uses_remaining=remaining,
    )


def confirm_decrypt(db: Session, *, decrypt_token, ip_address: str) -> ConfirmResult:
    token = db.execute(
        select(DecryptToken).where(DecryptToken.id == decrypt_token).with_for_update()
    ).scalar_one_or_none()

    # §5 confirm step 1 — missing / consumed / expired -> 410, log nothing new
    if token is None or token.consumed or token.expires_at < _utcnow():
        return ConfirmResult(
            ok=False,
            http_status=410,
            error_code="TOKEN_EXPIRED",
            message="This decrypt token is expired or already used.",
        )

    # §5 confirm step 2 — consume
    token.consumed = True
    # §5 confirm step 3 — new append-only decrypt_confirmed row
    _record_audit(
        db,
        license_key_id=token.license_key_id,
        attempted_key_string=None,
        ip_address=ip_address,
        hwid_hash=None,
        action=AuditAction.decrypt_confirmed,
        result=AuditResult.success,
    )
    db.commit()  # §5 step 4
    return ConfirmResult(ok=True, http_status=200)