"""FastAPI dependencies.

Step 1 scope: ``get_current_user`` only. (``get_current_seller`` /
``get_current_admin`` come in later steps per §7.) Decodes the bearer access
token, loads the user, and enforces ``is_active``.
"""

from __future__ import annotations

import ipaddress
import uuid

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.database import get_db
from app.core.security import ACCESS_TOKEN_TYPE, TokenError, decode_token
from app.exceptions import APIException
from app.models.user import User, UserRole

_bearer = HTTPBearer(auto_error=False)


def _unauthorized(message: str = "Not authenticated") -> APIException:
    return APIException(status_code=401, error_code="UNAUTHORIZED", message=message)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer),
    db: Session = Depends(get_db),
) -> User:
    if credentials is None or not credentials.credentials:
        raise _unauthorized()
    try:
        payload = decode_token(credentials.credentials, ACCESS_TOKEN_TYPE)
    except TokenError as exc:
        raise _unauthorized(str(exc)) from exc

    subject = payload.get("sub")
    if not subject:
        raise _unauthorized("Invalid token payload")
    try:
        user_id = uuid.UUID(str(subject))
    except (ValueError, TypeError) as exc:
        raise _unauthorized("Invalid token subject") from exc

    user = db.get(User, user_id)
    if user is None or not user.is_active:
        raise _unauthorized("User not found or inactive")
    return user




def get_current_admin(current_user: User = Depends(get_current_user)) -> User:
    """Require an admin user (§13.4). Non-admin authenticated callers get 403;
    unauthenticated callers already get 401 from get_current_user. Role is read
    from the DB user (not the token claim) so a forged role cannot escalate.

    NOTE: TOTP, stricter admin-login rate limiting, and shorter admin token
    lifetime (§13.4 items 2/3/6) are a later hardening pass, not this step.
    """
    if current_user.role is not UserRole.admin:
        raise APIException(
            status_code=403,
            error_code="UNAUTHORIZED",
            message="Admin privileges required.",
        )
    return current_user



def client_ip(request: Request) -> str:
    """INET-safe client IP for audit logging (a valid IP, else loopback)."""
    forwarded = request.headers.get("x-forwarded-for")
    candidate = (
        forwarded.split(",")[0].strip()
        if forwarded
        else (request.client.host if request.client else "")
    )
    try:
        ipaddress.ip_address(candidate)
        return candidate
    except ValueError:
        return "127.0.0.1"


def require_admin_ip(request: Request) -> None:
    """App-level IP allowlist for /admin/* (§13.4 item 4). Empty/unset = disabled.

    Uses the real TCP peer (request.client.host), not the spoofable XFF header.
    Defense-in-depth only — NOT a substitute for infra-level (reverse proxy /
    Cloudflare Access / VPN) gating, since request.client is the proxy when
    deployed behind one.
    """
    raw = (settings.ADMIN_IP_ALLOWLIST or "").strip()
    if not raw:
        return
    networks = []
    for entry in raw.split(","):
        entry = entry.strip()
        if not entry:
            continue
        try:
            networks.append(ipaddress.ip_network(entry, strict=False))
        except ValueError:
            continue
    peer = request.client.host if request.client else ""
    try:
        addr = ipaddress.ip_address(peer)
    except ValueError:
        raise APIException(
            status_code=403,
            error_code="UNAUTHORIZED",
            message="Admin access is not permitted from this network.",
        )
    if not any(addr in net for net in networks):
        raise APIException(
            status_code=403,
            error_code="UNAUTHORIZED",
            message="Admin access is not permitted from this network.",
        )