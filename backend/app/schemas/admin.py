"""Admin response schemas — matches openapi.yaml AuditLogEntry."""

from __future__ import annotations

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict

from app.models.audit_log import AuditAction, AuditResult


class AuditLogEntryResponse(BaseModel):
    """Matches openapi.yaml components.schemas.AuditLogEntry."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    ip_address: str
    hwid_hash: str | None = None
    action: AuditAction
    result: AuditResult
    created_at: datetime



class AdminUserResponse(BaseModel):
    """A user row for the admin user-management screen."""

    email: str
    role: str
    status: str  # "active" | "suspended"
    created_at: datetime


class ToggleStatusRequest(BaseModel):
    email: str


class CommissionBracket(BaseModel):
    min: float
    max: float
    rate: float  # percent


class CommissionRatesRequest(BaseModel):
    brackets: list[CommissionBracket]


class AdminFileResponse(BaseModel):
    """A marketplace listing with its seller, for admin oversight."""

    id: UUID
    title: str
    price: float
    is_active: bool
    default_uses_per_key: int
    seller_email: str
    created_at: datetime


class AdminKeyResponse(BaseModel):
    """An issued license key with the seller it came from and the buyer who holds it."""

    key_string: str
    file_title: str
    seller_email: str
    buyer_email: str
    uses_remaining: int
    status: str
    issued_at: datetime


class AdminTransactionResponse(BaseModel):
    """A transaction row for the admin commission ledger / audit."""

    id: UUID
    buyer_email: str
    item: str  # file title, or "Key credit pack" for a credit top-up
    amount: float
    commission_amount: float | None = None
    commission_rate: float | None = None
    status: str
    created_at: datetime