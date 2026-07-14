"""Auth request/response schemas — shapes match ``openapi.yaml`` exactly.

RegisterRequest / LoginRequest / AuthResponse / ErrorResponse mirror the
components in openapi.yaml. RegisterRequest accepts an optional ``role`` that
is constrained to ``buyer`` or ``seller`` — there is NO public path to the
``admin`` role (§13.4 rule 7); admins are seeded server-side only.
"""

from __future__ import annotations

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.models.user import UserRole


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8)
    # Public self-registration may choose buyer or seller. NEVER admin: there is
    # no public code path to an admin account (§13.4 rule 7) — admins are seeded
    # server-side only. Any other value (admin included) is rejected by this
    # Literal as a 400 VALIDATION_ERROR before the route body runs.
    role: Literal["buyer", "seller"] = "buyer"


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
