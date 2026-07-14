"""Admin response schemas — matches openapi.yaml AuditLogEntry."""

from __future__ import annotations

from datetime import datetime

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
