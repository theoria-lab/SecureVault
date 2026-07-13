"""``decrypt_tokens`` table — IMPLEMENTATION_PLAN.md §4.

Single-use, short-TTL tokens stored server-side (not a replayable JWT, §2).
The row's ``id`` IS the token handed to the client on a successful verify;
``consumed`` flips true on ``/confirm-decrypt`` to make replay impossible.
"""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Uuid
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class DecryptToken(Base):
    __tablename__ = "decrypt_tokens"

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    license_key_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("license_keys.id"), nullable=False, index=True
    )
    expires_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    consumed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    def __repr__(self) -> str:  # pragma: no cover - debugging aid
        return f"<DecryptToken id={self.id} consumed={self.consumed}>"
