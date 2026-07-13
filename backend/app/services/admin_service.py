"""Admin-action audit helper (§13.4 item 5)."""

from __future__ import annotations

from sqlalchemy.orm import Session

from app.models.admin_action_log import AdminActionLog

ADMIN_ACTION_LOGIN = "admin_login"
ADMIN_ACTION_DISPUTE_LOOKUP = "dispute_lookup"


def record_admin_action(
    db: Session,
    *,
    admin_user_id,
    action: str,
    target: str | None,
    ip_address: str,
) -> None:
    """Append one admin_action_logs row. Caller commits."""
    db.add(
        AdminActionLog(
            admin_user_id=admin_user_id,
            action=action,
            target=target,
            ip_address=ip_address,
        )
    )
