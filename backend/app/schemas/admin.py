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
