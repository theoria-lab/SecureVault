"""Buyer request/response schemas (Step 5/6)."""

from __future__ import annotations

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict

from app.models.license_key import KeyStatus


class PurchaseRequest(BaseModel):
    file_id: UUID


class PurchaseResponse(BaseModel):
    razorpay_order_id: str
    amount: float


class LicenseKeySummary(BaseModel):
    """Matches openapi.yaml components.schemas.LicenseKeySummary."""

    model_config = ConfigDict(from_attributes=True)

    key_string: str
    file_id: UUID
    uses_remaining: int
    status: KeyStatus
    issued_at: datetime
