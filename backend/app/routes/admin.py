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
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import client_ip, get_current_admin, require_admin_ip
from app.exceptions import APIException
from app.models.audit_log import AuditLog
from app.models.license_key import LicenseKey
from app.models.user import User
from app.schemas.admin import AuditLogEntryResponse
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
