"""``audit_logs`` table — IMPLEMENTATION_PLAN.md §4 (append-only).

Every verify/confirm attempt (§5) writes exactly one row. ``license_key_id`` is
nullable with ON DELETE SET NULL so the audit trail survives key/user deletion.
``attempted_key_string`` records the raw string even on a garbage-key lookup
that matches nothing (brute-force detection).
"""

from __future__ import annotations

import enum
import uuid
from datetime import datetime

from sqlalchemy import BigInteger, DateTime, Enum, ForeignKey, String, Uuid, func
from sqlalchemy.dialects.postgresql import INET
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class AuditAction(str, enum.Enum):
    verify_attempt = "verify_attempt"
    decrypt_confirmed = "decrypt_confirmed"


class AuditResult(str, enum.Enum):
    success = "success"
    invalid_key = "invalid_key"
    hwid_mismatch = "hwid_mismatch"
    exhausted = "exhausted"
    expired = "expired"
    revoked = "revoked"


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    license_key_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("license_keys.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    attempted_key_string: Mapped[str | None] = mapped_column(String, nullable=True)
    ip_address: Mapped[str] = mapped_column(INET, nullable=False)
    hwid_hash: Mapped[str | None] = mapped_column(String, nullable=True)
    action: Mapped[AuditAction] = mapped_column(
        Enum(AuditAction, name="audit_action"), nullable=False
    )
    result: Mapped[AuditResult] = mapped_column(
        Enum(AuditResult, name="audit_result"), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    def __repr__(self) -> str:  # pragma: no cover - debugging aid
        return f"<AuditLog id={self.id} action={self.action} result={self.result}>"
