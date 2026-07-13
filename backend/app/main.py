"""FastAPI application entrypoint.

Registers the auth router, the ``/health`` check, and the shared error-envelope
exception handlers. On startup it waits for Postgres to be reachable; the schema
is created by Alembic migrations (``alembic upgrade head`` runs before uvicorn,
see docker-compose.yml) per §9 Step 7.
"""

from __future__ import annotations

import logging
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.exc import OperationalError

from app.core.config import settings
from app.core.database import engine
from app.exceptions import register_exception_handlers

# Import models so they are registered on Base.metadata before create_all().
from app.models import user as _user  # noqa: F401
from app.routes import auth as auth_routes
from app.routes import seller as seller_routes
from app.routes import license as license_routes
from app.routes import admin as admin_routes
from app.routes import buyer as buyer_routes
from app.routes import payment as payment_routes

logger = logging.getLogger("securevault")


def init_db(retries: int = 15, delay: float = 2.0) -> None:
    """Wait until Postgres accepts connections.

    Schema creation is owned by Alembic now (``alembic upgrade head`` runs
    before uvicorn — see docker-compose.yml), so this NO LONGER creates tables.
    It only blocks until the DB is reachable, as a startup safety net (§9 Step 7).
    """
    last_error: Exception | None = None
    for attempt in range(1, retries + 1):
        try:
            with engine.connect() as conn:
                conn.execute(text("SELECT 1"))
            logger.info("Database reachable.")
            return
        except OperationalError as exc:  # DB not up yet
            last_error = exc
            logger.warning("DB not ready (attempt %d/%d): %s", attempt, retries, exc)
            time.sleep(delay)
    raise RuntimeError(
        f"Database not reachable after {retries} attempts"
    ) from last_error


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    yield


def create_app() -> FastAPI:
    app = FastAPI(title="SecureVault DRM API", version="1.0.0", lifespan=lifespan)
    _cors = [o.strip() for o in settings.CORS_ORIGINS.split(",") if o.strip()]
    app.add_middleware(
        CORSMiddleware,
        allow_origins=_cors,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    register_exception_handlers(app)
    app.include_router(auth_routes.router)
    app.include_router(seller_routes.router)
    app.include_router(license_routes.router)
    app.include_router(admin_routes.router)
    app.include_router(buyer_routes.router)
    app.include_router(payment_routes.router)

    @app.get("/health", tags=["health"])
    def health() -> dict[str, str]:
        return {"status": "ok"}

    return app


app = create_app()
