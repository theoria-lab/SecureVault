"""Auth request/response schemas — shapes match ``openapi.yaml`` exactly.

RegisterRequest / LoginRequest / AuthResponse / ErrorResponse mirror the
components in openapi.yaml. Note RegisterRequest intentionally has NO ``role``
field: there is no public path to choose a role (admin least of all, §13.4).
"""

from __future__ import annotations

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.models.user import UserRole


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str
    totp_code: str | None = None  # required for admin accounts (§13.4)


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int


class ErrorResponse(BaseModel):
    error_code: str
    message: str


class UserResponse(BaseModel):
    """Payload for the authenticated dummy route GET /auth/me."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    email: EmailStr
    role: UserRole
    keys_remaining: int
    is_active: bool
    created_at: datetime
