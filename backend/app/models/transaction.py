"""``transactions`` table — IMPLEMENTATION_PLAN.md §4."""

from __future__ import annotations

import enum
import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import DateTime, Enum, ForeignKey, Integer, Numeric, String, Uuid, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base


class TransactionStatus(str, enum.Enum):
    created = "created"
    paid = "paid"
    failed = "failed"
    refunded = "refunded"


class Transaction(Base):
    __tablename__ = "transactions"

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    buyer_id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("users.id"), nullable=False, index=True
    )
    file_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True), ForeignKey("encrypted_files.id"), nullable=True, index=True
    )
    license_key_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid(as_uuid=True),
        ForeignKey("license_keys.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    razorpay_order_id: Mapped[str] = mapped_column(
        String, nullable=False, unique=True, index=True
    )
    razorpay_payment_id: Mapped[str | None] = mapped_column(String, nullable=True)
    amount: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    # Credits to grant on capture for a key-pack purchase (NULL for file buys).
    # Persisted at buy-pack time so the webhook grants exactly the chosen pack's
    # credits, independent of any later catalog/price change.
    credits_granted: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # Platform commission recorded on a marketplace sale (NULL for key-pack buys).
    commission_amount: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    commission_rate: Mapped[Decimal | None] = mapped_column(Numeric(5, 2), nullable=True)
    status: Mapped[TransactionStatus] = mapped_column(
        Enum(TransactionStatus, name="transaction_status"),
        nullable=False,
        default=TransactionStatus.created,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=func.now()
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<Transaction id={self.id} status={self.status} order={self.razorpay_order_id}>"
