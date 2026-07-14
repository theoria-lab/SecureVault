"""Admin routes (§13.4) — under /admin, behind get_current_admin.

GET /admin/disputes/{key_string}: the dispute-resolution trail for a real license
key. 404 if no LicenseKey with that key_string exists (a string only ever seen as
an invalid attempt has no license/dispute behind it). A real key's trail includes
rows tied by license_key_id AND rows whose attempted_key_string == the key_string
(e.g. the §5 file_id-mismatch branch logs the real key_string with
license_key_id=NULL) so the trail is complete. Oldest first.
"""

from __future__ import annotations

import json
from pathlib import Path

from fastapi import APIRouter, Depends, Request
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.deps import client_ip, get_current_admin, require_admin_ip
from app.exceptions import APIException
from app.models.audit_log import AuditLog
from app.models.license_key import LicenseKey
from app.models.user import User, UserRole
from app.schemas.admin import (
    AdminUserResponse,
    AuditLogEntryResponse,
    CommissionBracket,
    CommissionRatesRequest,
    ToggleStatusRequest,
)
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

_COMMISSION_FILE = Path(settings.STORAGE_LOCAL_DIR).parent / "commission_rates.json"
_DEFAULT_COMMISSION: list[dict] = [
    {"min": 0, "max": 100, "rate": 1},
    {"min": 100, "max": 500, "rate": 5},
    {"min": 500, "max": 1000, "rate": 10},
    {"min": 1000, "max": 999999, "rate": 15},
]


def _load_commission() -> list[dict]:
    try:
        if _COMMISSION_FILE.exists():
            return json.loads(_COMMISSION_FILE.read_text())
    except Exception:  # pragma: no cover - fall back to defaults on any read error
        pass
    return _DEFAULT_COMMISSION


def _save_commission(brackets: list[dict]) -> None:
    _COMMISSION_FILE.parent.mkdir(parents=True, exist_ok=True)
    _COMMISSION_FILE.write_text(json.dumps(brackets))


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
    return _load_commission()


@router.post("/commission-rates", response_model=list[CommissionBracket])
def set_commission_rates(
    payload: CommissionRatesRequest,
    request: Request,
    current_admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
) -> list[dict]:
    brackets = [b.model_dump() for b in payload.brackets]
    _save_commission(brackets)
    record_admin_action(
        db,
        admin_user_id=current_admin.id,
        action="commission_update",
        target="commission_rates",
        ip_address=client_ip(request),
    )
    db.commit()
    return brackets
