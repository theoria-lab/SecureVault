"""Auth tests — proves the §9 Step 1 Definition of Done.

Covers, at minimum:
- register a new user
- log in
- hit an authenticated dummy route (/auth/me) with a valid access token
- a WRONG PASSWORD is rejected
- an EXPIRED TOKEN is rejected

Plus: refresh via httpOnly cookie, access/refresh token-type separation,
login rate limiting, public buyer/seller self-registration, and the invariant
that no public request can create an admin (§13.4).
"""

from __future__ import annotations

from datetime import timedelta

from app.core.config import settings
from app.core.security import create_access_token, create_refresh_token
from app.models.user import UserRole

DEFAULT_PASSWORD = "Sup3rSecret!"


def _register(client, email, password=DEFAULT_PASSWORD):
    return client.post("/auth/register", json={"email": email, "password": password})


# --- health / config sanity -------------------------------------------------


def test_health(client):
    resp = client.get("/health")
    assert resp.status_code == 200
    assert resp.json() == {"status": "ok"}


def test_secret_keys_are_distinct():
    # §2/§7 + SECURITY.md: the two secrets must never be the same value.
    assert settings.SECRET_KEY != settings.JWT_SECRET_KEY


# --- register ---------------------------------------------------------------


def test_register_success(client, unique_email):
    resp = _register(client, unique_email)
    assert resp.status_code == 201, resp.text
    body = resp.json()
    assert body["access_token"]
    assert body["token_type"] == "bearer"
    assert body["expires_in"] == settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60


def test_register_duplicate_email_rejected(client, unique_email):
    assert _register(client, unique_email).status_code == 201
    resp = _register(client, unique_email)
    assert resp.status_code == 400
    assert resp.json()["error_code"] == "VALIDATION_ERROR"


def test_register_short_password_rejected(client, unique_email):
    resp = client.post(
        "/auth/register", json={"email": unique_email, "password": "short"}
    )
    assert resp.status_code == 400
    assert resp.json()["error_code"] == "VALIDATION_ERROR"


def test_register_cannot_self_assign_admin(client, unique_email):
    # role=admin must be REJECTED outright (not silently downgraded): there is
    # no public code path to an admin account (§13.4 rule 7).
    resp = client.post(
        "/auth/register",
        json={"email": unique_email, "password": DEFAULT_PASSWORD, "role": "admin"},
    )
    assert resp.status_code == 400
    assert resp.json()["error_code"] == "VALIDATION_ERROR"


def test_register_invalid_role_rejected(client, unique_email):
    # Any role outside buyer|seller (typo or escalation attempt) is a 400.
    resp = client.post(
        "/auth/register",
        json={
            "email": unique_email,
            "password": DEFAULT_PASSWORD,
            "role": "superadmin",
        },
    )
    assert resp.status_code == 400
    assert resp.json()["error_code"] == "VALIDATION_ERROR"


def test_register_as_seller(client, unique_email):
    # Public registration supports buyer OR seller (FrontendBrief contract).
    resp = client.post(
        "/auth/register",
        json={"email": unique_email, "password": DEFAULT_PASSWORD, "role": "seller"},
    )
    assert resp.status_code == 201, resp.text
    token = resp.json()["access_token"]
    me = client.get("/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["role"] == UserRole.seller.value


def test_register_explicit_buyer(client, unique_email):
    resp = client.post(
        "/auth/register",
        json={"email": unique_email, "password": DEFAULT_PASSWORD, "role": "buyer"},
    )
    assert resp.status_code == 201, resp.text
    token = resp.json()["access_token"]
    me = client.get("/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.json()["role"] == UserRole.buyer.value


def test_register_defaults_to_buyer(client, unique_email):
    # role omitted -> buyer (backward compatible with pre-seller callers).
    token = _register(client, unique_email).json()["access_token"]
    me = client.get("/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["role"] == UserRole.buyer.value


# --- login ------------------------------------------------------------------


def test_login_success(client, unique_email):
    _register(client, unique_email)
    resp = client.post(
        "/auth/login", json={"email": unique_email, "password": DEFAULT_PASSWORD}
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["access_token"]


def test_login_wrong_password_rejected(client, unique_email):
    _register(client, unique_email)
    resp = client.post(
        "/auth/login", json={"email": unique_email, "password": "WrongPassword!"}
    )
    assert resp.status_code == 401
    assert resp.json()["error_code"] == "UNAUTHORIZED"


def test_login_unknown_email_rejected(client, unique_email):
    resp = client.post(
        "/auth/login", json={"email": unique_email, "password": "whatever123"}
    )
    assert resp.status_code == 401
    assert resp.json()["error_code"] == "UNAUTHORIZED"


# --- authenticated dummy route ----------------------------------------------


def test_authenticated_route_with_valid_token(client, unique_email):
    token = _register(client, unique_email).json()["access_token"]
    resp = client.get("/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert resp.status_code == 200
    assert resp.json()["email"] == unique_email


def test_authenticated_route_requires_token(client):
    resp = client.get("/auth/me")
    assert resp.status_code == 401
    assert resp.json()["error_code"] == "UNAUTHORIZED"


def test_authenticated_route_rejects_garbage_token(client):
    resp = client.get("/auth/me", headers={"Authorization": "Bearer not-a-real-jwt"})
    assert resp.status_code == 401
    assert resp.json()["error_code"] == "UNAUTHORIZED"


def test_expired_access_token_rejected(client, unique_email):
    token = _register(client, unique_email).json()["access_token"]
    user_id = client.get(
        "/auth/me", headers={"Authorization": f"Bearer {token}"}
    ).json()["id"]

    expired = create_access_token(
        subject=user_id, role=UserRole.buyer, expires_delta=timedelta(minutes=-5)
    )
    resp = client.get("/auth/me", headers={"Authorization": f"Bearer {expired}"})
    assert resp.status_code == 401
    assert resp.json()["error_code"] == "UNAUTHORIZED"


# --- refresh ----------------------------------------------------------------


def test_refresh_issues_new_access_token(client, unique_email):
    # register sets the httpOnly refresh cookie on the client's jar.
    _register(client, unique_email)
    resp = client.post("/auth/refresh")
    assert resp.status_code == 200, resp.text
    assert resp.json()["access_token"]


def test_refresh_without_cookie_rejected(client):
    resp = client.post("/auth/refresh")
    assert resp.status_code == 401
    assert resp.json()["error_code"] == "UNAUTHORIZED"


def test_refresh_token_not_accepted_as_access_token(client, unique_email):
    token = _register(client, unique_email).json()["access_token"]
    user_id = client.get(
        "/auth/me", headers={"Authorization": f"Bearer {token}"}
    ).json()["id"]

    # A refresh token must not authenticate an access-only route (type claim).
    refresh = create_refresh_token(subject=user_id)
    resp = client.get("/auth/me", headers={"Authorization": f"Bearer {refresh}"})
    assert resp.status_code == 401


# --- rate limiting ----------------------------------------------------------


def test_login_rate_limited_after_five_attempts(client, unique_email):
    _register(client, unique_email)
    # 5 attempts are allowed (wrong password -> 401 each) ...
    for _ in range(settings.LOGIN_RATE_LIMIT_MAX_ATTEMPTS):
        resp = client.post(
            "/auth/login", json={"email": unique_email, "password": "WrongPassword!"}
        )
        assert resp.status_code == 401
    # ... the 6th within the window is blocked, even with correct credentials.
    resp = client.post(
        "/auth/login", json={"email": unique_email, "password": DEFAULT_PASSWORD}
    )
    assert resp.status_code == 429
    assert resp.json()["error_code"] == "RATE_LIMITED"
