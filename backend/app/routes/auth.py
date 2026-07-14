"""Auth routes: register, login, refresh, plus a dummy authenticated route.

All routes are plain ``def`` (sync) per §2. Response bodies match
``openapi.yaml``'s ``/auth/*`` shapes (AuthResponse). The refresh token is
delivered as an httpOnly cookie (§7); the access token is in the JSON body.

Security invariants enforced here:
- Public registration creates a ``buyer`` or ``seller`` (the caller may choose
  via the optional ``role`` field). There is NO code path that can set
  ``role="admin"`` from a request (§13.4 rule 7) — the schema constrains role to
  a buyer|seller Literal and the route re-checks it.
- ``/auth/login`` is rate limited to 5 attempts / IP / 15 min (§7).
"""

from __future__ import annotations

import uuid
from datetime import timedelta

import pyotp
from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core import rate_limit
from app.core.config import settings
from app.core.database import get_db
from app.core.deps import client_ip, get_current_user
from app.core.security import (
    REFRESH_TOKEN_TYPE,
    TokenError,
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    verify_password,
)
from app.exceptions import APIException
from app.models.user import User, UserRole
from app.schemas.auth import AuthResponse, LoginRequest, RegisterRequest, UserResponse
from app.services.admin_service import ADMIN_ACTION_LOGIN, record_admin_action

router = APIRouter(prefix="/auth", tags=["auth"])


def _access_expires_in() -> int:
    return settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60


def _set_refresh_cookie(response: Response, user: User) -> None:
    refresh_token = create_refresh_token(subject=user.id)
    response.set_cookie(
        key=settings.REFRESH_COOKIE_NAME,
        value=refresh_token,
        httponly=True,
        secure=settings.COOKIE_SECURE,
        samesite=settings.COOKIE_SAMESITE,
        path=settings.REFRESH_COOKIE_PATH,
        max_age=settings.REFRESH_TOKEN_EXPIRE_DAYS * 24 * 60 * 60,
    )


def _issue_auth_response(response: Response, user: User) -> AuthResponse:
    _set_refresh_cookie(response, user)
    access_token = create_access_token(subject=user.id, role=user.role)
    return AuthResponse(
        access_token=access_token,
        token_type="bearer",
        expires_in=_access_expires_in(),
    )


@router.post(
    "/register",
    response_model=AuthResponse,
    status_code=status.HTTP_201_CREATED,
)
def register(
    payload: RegisterRequest,
    response: Response,
    db: Session = Depends(get_db),
) -> AuthResponse:
    existing = db.execute(
        select(User).where(User.email == payload.email)
    ).scalar_one_or_none()
    if existing is not None:
        raise APIException(
            status_code=status.HTTP_400_BAD_REQUEST,
            error_code="VALIDATION_ERROR",
            message="Email already registered.",
        )

    # Role is constrained to buyer|seller by RegisterRequest; this explicit
    # guard is a defense-in-depth backstop so an admin can NEVER be created via
    # a public request even if that schema is ever loosened (§13.4 rule 7).
    requested_role = UserRole(payload.role)
    if requested_role is UserRole.admin:
        raise APIException(
            status_code=status.HTTP_400_BAD_REQUEST,
            error_code="VALIDATION_ERROR",
            message="Cannot self-register as an admin.",
        )

    user = User(
        email=payload.email,
        password_hash=hash_password(payload.password),
        role=requested_role,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return _issue_auth_response(response, user)


@router.post("/login", response_model=AuthResponse)
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> AuthResponse:
    ip = client_ip(request)

    user = db.execute(
        select(User).where(User.email == payload.email)
    ).scalar_one_or_none()
    is_admin = user is not None and user.role is UserRole.admin

    # Admin logins get a stricter, separately-bucketed rate limit (§13.4 item 6).
    if is_admin:
        limit = settings.ADMIN_LOGIN_RATE_LIMIT_MAX_ATTEMPTS
        bucket = f"admin-login:{ip}"
    else:
        limit = settings.LOGIN_RATE_LIMIT_MAX_ATTEMPTS
        bucket = f"login:{ip}"
    if not rate_limit.is_allowed(bucket, limit):
        raise APIException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            error_code="RATE_LIMITED",
            message="Too many login attempts. Please try again later.",
        )

    # One generic 401 for every credential failure (email, password, TOTP,
    # missing secret) so the caller cannot tell which factor failed.
    def _reject() -> APIException:
        return APIException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            error_code="UNAUTHORIZED",
            message="Invalid email or password.",
        )

    if user is None or not verify_password(payload.password, user.password_hash):
        raise _reject()
    if not user.is_active:
        raise _reject()

    if is_admin:
        # §13.4 item 2 — admins MUST present a valid TOTP; an admin with no
        # configured secret cannot log in at all.
        if (
            not user.totp_secret
            or not payload.totp_code
            or not pyotp.TOTP(user.totp_secret).verify(payload.totp_code, valid_window=1)
        ):
            raise _reject()

        # §13.4 item 3 — shorter admin session and NO refresh cookie (forces a
        # full password+TOTP relogin instead of a silent refresh).
        access_token = create_access_token(
            subject=user.id,
            role=user.role,
            expires_delta=timedelta(minutes=settings.ADMIN_ACCESS_TOKEN_EXPIRE_MINUTES),
        )
        record_admin_action(
            db,
            admin_user_id=user.id,
            action=ADMIN_ACTION_LOGIN,
            target=None,
            ip_address=ip,
        )
        db.commit()
        return AuthResponse(
            access_token=access_token,
            token_type="bearer",
            expires_in=settings.ADMIN_ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        )

    return _issue_auth_response(response, user)


@router.post("/refresh", response_model=AuthResponse)
def refresh(
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> AuthResponse:
    token = request.cookies.get(settings.REFRESH_COOKIE_NAME)
    if not token:
        raise APIException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            error_code="UNAUTHORIZED",
            message="Missing refresh token.",
        )
    try:
        payload = decode_token(token, REFRESH_TOKEN_TYPE)
    except TokenError as exc:
        raise APIException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            error_code="UNAUTHORIZED",
            message="Invalid refresh token.",
        ) from exc

    try:
        user_id = uuid.UUID(str(payload.get("sub")))
    except (ValueError, TypeError) as exc:
        raise APIException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            error_code="UNAUTHORIZED",
            message="Invalid refresh token.",
        ) from exc

    user = db.get(User, user_id)
    if user is None or not user.is_active:
        raise APIException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            error_code="UNAUTHORIZED",
            message="User not found or inactive.",
        )
    # §13.4 item 3 — admins never silently refresh; force a full re-login (+TOTP).
    if user.role is UserRole.admin:
        raise APIException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            error_code="UNAUTHORIZED",
            message="Admin sessions require a full re-login.",
        )
    # Rotate the refresh cookie and issue a fresh access token.
    return _issue_auth_response(response, user)


@router.get("/me", response_model=UserResponse)
def me(current_user: User = Depends(get_current_user)) -> User:
    """Authenticated dummy route required by §9 Step 1 Definition of Done."""
    return current_user
