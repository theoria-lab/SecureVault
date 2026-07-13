"""License verify/confirm schemas — match ``openapi.yaml`` exactly (§5)."""

from __future__ import annotations

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel


class VerifyRequest(BaseModel):
    key_string: str
    file_id: UUID
    hwid_hash: str


class VerifyResponse(BaseModel):
    decrypt_token: UUID
    decryption_key_material: str
    expires_at: datetime
    uses_remaining: int


class ConfirmDecryptRequest(BaseModel):
    decrypt_token: UUID
