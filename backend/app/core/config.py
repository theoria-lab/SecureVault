"""Application settings.

Driven by environment variables / a local ``.env`` file via pydantic-settings.
Per IMPLEMENTATION_PLAN.md §2 and §7 (and SECURITY.md), ``SECRET_KEY`` and
``JWT_SECRET_KEY`` MUST be distinct values — this is enforced at load time.
"""

from __future__ import annotations

from dataclasses import dataclass
from decimal import Decimal

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    ENVIRONMENT: str = "development"

    # --- CORS (browser frontend origins allowed to call the API) ------------
    # CSV of origins allowed to call the API from a browser (the Next.js dev
    # server). Override via .env / environment for other hosts.
    CORS_ORIGINS: str = "http://localhost:3000"

    # --- Database -----------------------------------------------------------
    # Sync SQLAlchemy URL. The driver is chosen by the URL scheme, e.g.
    #   postgresql+psycopg2://user:pw@host:5432/db   (Docker / production)
    # The default targets the docker-compose "db" service credentials so a
    # fresh `docker-compose up` works with zero manual steps.
    DATABASE_URL: str = (
        "postgresql+psycopg2://securevault:securevault_dev_pw@localhost:5432/securevault"
    )

    # --- Secrets ------------------------------------------------------------
    # These defaults are obvious, non-production placeholders so the app can
    # boot for local dev. Real values come from the environment / .env and are
    # never committed (see SECURITY.md).
    SECRET_KEY: str = "dev-only-app-secret-change-me"
    JWT_SECRET_KEY: str = "dev-only-jwt-secret-distinct-change-me"
    JWT_ALGORITHM: str = "HS256"

    # --- Token lifetimes ----------------------------------------------------
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 30  # §7: 30 minute access token
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7  # §7: 7 day refresh token

    # --- Login rate limiting (§7: 5 attempts / IP / 15 min) -----------------
    LOGIN_RATE_LIMIT_MAX_ATTEMPTS: int = 5
    LOGIN_RATE_LIMIT_WINDOW_MINUTES: int = 15

    # --- Refresh-token cookie (§7: httpOnly cookie) -------------------------
    REFRESH_COOKIE_NAME: str = "refresh_token"
    REFRESH_COOKIE_PATH: str = "/auth"
    COOKIE_SECURE: bool = False  # True in production (HTTPS only)
    COOKIE_SAMESITE: str = "lax"

    # --- Admin hardening (§13.4) --------------------------------------------
    ADMIN_ACCESS_TOKEN_EXPIRE_MINUTES: int = 15  # shorter admin session (item 3)
    ADMIN_LOGIN_RATE_LIMIT_MAX_ATTEMPTS: int = 3  # stricter admin login (item 6)
    ADMIN_IP_ALLOWLIST: str = ""  # CSV of IPs/CIDRs; empty = disabled (item 4)

    # --- Payments / Razorpay (§9 Step 5) ------------------------------------
    # Env-driven; never hardcode real keys (SECURITY.md). KEY_ID/SECRET are only
    # used for the outbound order API (mocked in tests). WEBHOOK_SECRET verifies
    # inbound webhook HMAC signatures (dev placeholder so tests can sign bodies).
    RAZORPAY_KEY_ID: str = ""
    RAZORPAY_KEY_SECRET: str = ""
    RAZORPAY_WEBHOOK_SECRET: str = "dev-only-razorpay-webhook-secret-change-me"

    # --- License keys (§9 Step 6) -------------------------------------------
    # How many decrypt uses each issued license key grants. The purchasable
    # key-pack catalog itself is the module-level KEY_PACKS below.
    DEFAULT_USES_PER_KEY: int = 3  # decrypts allowed per license key

    # --- Fraud detection (§9 Step 8) — detection-only monitoring hook -------
    FRAUD_DISTINCT_IP_THRESHOLD: int = 5  # flag a key hit from >= N distinct IPs
    FRAUD_WINDOW_HOURS: int = 1  # ...within this rolling window (hours)

    # --- Fraud ML model (§9 Step 8b) — unsupervised IsolationForest --------
    FRAUD_MODEL_PATH: str = "models/fraud_isolation_forest.joblib"
    FRAUD_MODEL_MIN_TRAINING_SAMPLES: int = 500  # below this -> Step 8 threshold fallback
    FRAUD_MODEL_CONTAMINATION: float = 0.05  # IsolationForest expected-anomaly fraction

    # --- File storage (§9 Step 9) — dev local disk; S3/R2 seam for later ---
    STORAGE_BACKEND: str = "local"  # "local" (dev) | "s3" (not implemented yet)
    STORAGE_LOCAL_DIR: str = "storage/uploads"  # dev-only local upload dir
    STORAGE_UPLOAD_URL_TTL_SECONDS: int = 900  # upload-target expiry (15 min)

    @field_validator("DATABASE_URL")
    @classmethod
    def _normalize_db_url(cls, v: str) -> str:
        # Managed Postgres providers hand out postgres:// URLs; SQLAlchemy 2.x
        # needs the driver-qualified scheme.
        if v.startswith("postgres://"):
            return "postgresql+psycopg2://" + v[len("postgres://") :]
        if v.startswith("postgresql://"):
            return "postgresql+psycopg2://" + v[len("postgresql://") :]
        return v

    @field_validator("DATABASE_URL")
    @classmethod
    def _normalize_db_url(cls, v: str) -> str:
        # Managed Postgres providers hand out postgres:// URLs; SQLAlchemy 2.x
        # needs the driver-qualified scheme.
        if v.startswith("postgres://"):
            return "postgresql+psycopg2://" + v[len("postgres://") :]
        if v.startswith("postgresql://"):
            return "postgresql+psycopg2://" + v[len("postgresql://") :]
        return v

    @model_validator(mode="after")
    def _secrets_must_differ(self) -> "Settings":
        if self.SECRET_KEY == self.JWT_SECRET_KEY:
            raise ValueError(
                "SECRET_KEY and JWT_SECRET_KEY must be distinct values "
                "(IMPLEMENTATION_PLAN.md §2/§7, SECURITY.md)."
            )
        return self


settings = Settings()


# --- Seller key-pack catalog (§9 Step 6) ------------------------------------
# Prepaid credit model: buying a pack tops up the seller's ``keys_remaining`` by
# the pack's credit count on payment capture. This is a fixed product catalog
# (not per-environment config). The "value" pack is a 10 + 2 promotion (2 free).
@dataclass(frozen=True)
class KeyPack:
    id: str
    label: str
    credits: int
    price: Decimal  # INR


KEY_PACKS: tuple[KeyPack, ...] = (
    KeyPack(id="starter", label="Starter — 5 keys", credits=5, price=Decimal("299.00")),
    KeyPack(
        id="value",
        label="Value — 12 keys (10 + 2 free)",
        credits=12,
        price=Decimal("550.00"),
    ),
)
KEY_PACKS_BY_ID: dict[str, KeyPack] = {pack.id: pack for pack in KEY_PACKS}
