"""``license_keys`` table — IMPLEMENTATION_PLAN.md §4.

``key_string`` is unique + indexed (the hottest read path in the system) and is
generated via ``secrets`` in ``services/key_service.py`` — never sequential.
``hwid_hash`` stays NULL until first successful verify (Step 3), then locks.
"""

from __future__ import annotations

import enum
import uuid
from datetime import datetime

from sqlalchemy import DateTime, Enum, ForeignKey, SmallInteger, String, Uuid, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class KeyStatus(str, enum.Enum):
    active = "active"
    exhausted = "exhausted"
    revoked = "revoked"


class LicenseKey(Base):
    __tablename__ = "license_keys"

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    key_string: Mapped[str] = mapped_column(
        String(48), unique=True, index=True, nullable=False
    )
    file_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("encrypted_files.id"), nullable=False, index=True
    )
    buyer_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id"), nullable=False, index=True
    )
    hwid_hash: Mapped[str | None] = mapped_column(String, nullable=True)
    uses_remaining: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    status: Mapped[KeyStatus] = mapped_column(
        Enum(KeyStatus, name="key_status"), nullable=False, default=KeyStatus.active
    )
    issued_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )
    last_used_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )

    def __repr__(self) -> str:  # pragma: no cover - debugging aid
        return f"<LicenseKey id={self.id} key_string={self.key_string} status={self.status}>"
