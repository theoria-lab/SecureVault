"""Admin routes (§13.4) — under /admin, behind get_current_admin.

GET /admin/disputes/{key_string}: the dispute-resolution trail for a real license
key. 404 if no LicenseKey with that key_string exists (a string only ever seen as
an invalid attempt has no license/dispute behind it). A real key's trail includes
rows tied by license_key_id AND rows whose attempted_key_string == the key_string
(e.g. the §5 file_id-mismatch branch logs the real key_string with
license_key_id=NULL) so the trail is complete. Oldest first.
"""

from __future__ import annotations

from fastapi import APIRouter, Depends, Request
from sqlalchemy import or_, select
from sqlalchemy.orm import Session, aliased

from app.core.database import get_db
from app.core.deps import client_ip, get_current_admin, require_admin_ip
from app.exceptions import APIException
from app.models.audit_log import AuditLog
from app.models.encrypted_file import EncryptedFile
from app.models.license_key import LicenseKey
from app.models.transaction import Transaction
from app.models.user import User, UserRole
from app.schemas.admin import (
    AdminFileResponse,
    AdminKeyResponse,
    AdminTransactionResponse,
    AdminUserResponse,
    AuditLogEntryResponse,
    CommissionBracket,
    CommissionRatesRequest,
    ToggleStatusRequest,
)
from app.services import commission_service
from app.services.admin_service import ADMIN_ACTION_DISPUTE_LOOKUP, record_admin_action

router = APIRouter(prefix="/admin", tags=["admin"], dependencies=[Depends(require_admin_ip)])


@router.get("/disputes/{key_string}", response_model=list[AuditLogEntryResponse])
def dispute_lookup(
    key_string: str,
    request: Request,
    current_admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> list[AuditLog]:
    # §13.4 item 5 — record the admin action for every call (target=key_string).
    record_admin_action(
        db,
        admin_user_id=current_admin.id,
        action=ADMIN_ACTION_DISPUTE_LOOKUP,
        target=key_string,
        ip_address=client_ip(request),
    )
    db.commit()
    key = db.execute(
        select(LicenseKey).where(LicenseKey.key_string == key_string)
    ).scalar_one_or_none()
    if key is None:
        raise APIException(
            status_code=404,
            error_code="INVALID_KEY",
            message="No license key found for that key_string.",
        )
    rows = (
        db.execute(
            select(AuditLog)
            .where(
                or_(
                    AuditLog.license_key_id == key.id,
                    AuditLog.attempted_key_string == key_string,
                )
            )
            .order_by(AuditLog.created_at.asc(), AuditLog.id.asc())
        )
        .scalars()
        .all()
    )
    return list(rows)



# ── Admin panel: user management + commission config ─────────────────────────
# Back the frontend admin user-management and commission-rate screens. All are
# admin-only (get_current_admin) and behind the same IP allowlist as the router.

# Commission brackets are loaded/saved via app.services.commission_service, so the
# same admin-editable table drives both this screen and the per-sale calculation.


@router.get("/users", response_model=list[AdminUserResponse])
def list_users(
    current_admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> list[AdminUserResponse]:
    users = db.execute(select(User).order_by(User.created_at.desc())).scalars().all()
    return [
        AdminUserResponse(
            email=u.email,
            role=u.role.value,
            status="active" if u.is_active else "suspended",
            created_at=u.created_at,
        )
        for u in users
    ]


@router.post("/users/toggle-status", response_model=AdminUserResponse)
def toggle_user_status(
    payload: ToggleStatusRequest,
    request: Request,
    current_admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> AdminUserResponse:
    user = db.execute(
        select(User).where(User.email == payload.email)
    ).scalar_one_or_none()
    if user is None:
        raise APIException(404, "VALIDATION_ERROR", "No user with that email.")
    if user.role is UserRole.admin:
        raise APIException(403, "UNAUTHORIZED", "Cannot change an admin account's status.")
    user.is_active = not user.is_active
    record_admin_action(
        db,
        admin_user_id=current_admin.id,
        action="user_status_toggle",
        target=payload.email,
        ip_address=client_ip(request),
    )
    db.commit()
    db.refresh(user)
    return AdminUserResponse(
        email=user.email,
        role=user.role.value,
        status="active" if user.is_active else "suspended",
        created_at=user.created_at,
    )


@router.get("/commission-rates", response_model=list[CommissionBracket])
def get_commission_rates(
    current_admin: User = Depends(get_current_admin),
) -> list[dict]:
    return commission_service.load_brackets()


@router.post("/commission-rates", response_model=list[CommissionBracket])
def set_commission_rates(
    payload: CommissionRatesRequest,
    request: Request,
    current_admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> list[dict]:
    brackets = [b.model_dump() for b in payload.brackets]
    commission_service.save_brackets(brackets)
    record_admin_action(
        db,
        admin_user_id=current_admin.id,
        action="commission_update",
        target="commission_rates",
        ip_address=client_ip(request),
    )
    db.commit()
    return brackets


@router.get("/files", response_model=list[AdminFileResponse])
def list_all_files(
    current_admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> list[AdminFileResponse]:
    # Full marketplace oversight: every listing and which seller owns it.
    rows = db.execute(
        select(EncryptedFile, User.email)
        .join(User, EncryptedFile.seller_id == User.id)
        .order_by(EncryptedFile.created_at.desc())
    ).all()
    return [
        AdminFileResponse(
            id=f.id,
            title=f.title,
            price=float(f.price),
            is_active=f.is_active,
            default_uses_per_key=f.default_uses_per_key,
            seller_email=seller_email,
            created_at=f.created_at,
        )
        for f, seller_email in rows
    ]


@router.get("/keys", response_model=list[AdminKeyResponse])
def list_all_keys(
    current_admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> list[AdminKeyResponse]:
    # Every issued license key with the seller it came from and the buyer holding it.
    seller = aliased(User)
    buyer = aliased(User)
    rows = db.execute(
        select(LicenseKey, EncryptedFile.title, seller.email, buyer.email)
        .join(EncryptedFile, LicenseKey.file_id == EncryptedFile.id)
        .join(seller, EncryptedFile.seller_id == seller.id)
        .join(buyer, LicenseKey.buyer_id == buyer.id)
        .order_by(LicenseKey.issued_at.desc())
    ).all()
    return [
        AdminKeyResponse(
            key_string=k.key_string,
            file_title=title,
            seller_email=seller_email,
            buyer_email=buyer_email,
            uses_remaining=k.uses_remaining,
            status=k.status.value,
            issued_at=k.issued_at,
        )
        for k, title, seller_email, buyer_email in rows
    ]


@router.get("/transactions", response_model=list[AdminTransactionResponse])
def list_transactions(
    current_admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> list[AdminTransactionResponse]:
    # Commission ledger: every transaction with the buyer, the item, and the
    # platform commission recorded on it (NULL for key-pack top-ups). Newest first.
    rows = db.execute(
        select(Transaction, User.email, EncryptedFile.title)
        .join(User, Transaction.buyer_id == User.id)
        .outerjoin(EncryptedFile, Transaction.file_id == EncryptedFile.id)
        .order_by(Transaction.created_at.desc())
    ).all()
    return [
        AdminTransactionResponse(
            id=t.id,
            buyer_email=email,
            item=title or "Key credit pack",
            amount=float(t.amount),
            commission_amount=float(t.commission_amount) if t.commission_amount is not None else None,
            commission_rate=float(t.commission_rate) if t.commission_rate is not None else None,
            status=t.status.value,
            created_at=t.created_at,
        )
        for t, email, title in rows
    ]