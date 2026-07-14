"""``encrypted_files`` table — IMPLEMENTATION_PLAN.md §4.

Metadata only: the API never touches the plaintext (§1/§2). ``storage_key`` is a
plain string reference to the already-encrypted blob in object storage, and
``file_hash_sha256`` is the declared hash of that encrypted blob (independent
hash verification per §13.2 step 4 is a later step, not Step 2).
"""

from __future__ import annotations

import secrets
import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    Numeric,
    SmallInteger,
    String,
    Uuid,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.config import settings
from app.core.database import Base


class EncryptedFile(Base):
    __tablename__ = "encrypted_files"

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    seller_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id"), nullable=False, index=True
    )
    title: Mapped[str] = mapped_column(String, nullable=False)
    storage_key: Mapped[str] = mapped_column(String, nullable=False)
    file_hash_sha256: Mapped[str] = mapped_column(String, nullable=False)
    encryption_passkey: Mapped[str] = mapped_column(
        String, nullable=False, default=lambda: secrets.token_urlsafe(32)
    )
    price: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    default_uses_per_key: Mapped[int] = mapped_column(
        SmallInteger, nullable=False, default=lambda: settings.DEFAULT_USES_PER_KEY
    )
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    def __repr__(self) -> str:  # pragma: no cover - debugging aid
        return f"<EncryptedFile id={self.id} title={self.title!r} seller_id={self.seller_id}>"
