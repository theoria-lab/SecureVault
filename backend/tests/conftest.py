"""Test fixtures for the auth suite.

Runs against a REAL PostgreSQL pointed at by ``DATABASE_URL`` (in the DoD flow
that is the docker-compose ``db`` service, reached via ``docker-compose exec``).
Tables are created via the app's own ``init_db()``. Each test uses unique
emails, so no cross-test DB cleanup is required, and the in-memory login rate
limiter is reset around every test for isolation.
"""

from __future__ import annotations

import sys
import uuid
from pathlib import Path

import pytest

# Make `import app` work regardless of the pytest invocation directory.
ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from fastapi.testclient import TestClient  # noqa: E402

from app.core import rate_limit  # noqa: E402
from app.core.database import SessionLocal, engine  # noqa: E402
from app.main import app, init_db  # noqa: E402


@pytest.fixture(scope="session", autouse=True)
def _prepare_database():
    init_db()
    yield


@pytest.fixture(autouse=True)
def _reset_rate_limiter():
    rate_limit.reset()
    yield
    rate_limit.reset()


@pytest.fixture()
def client():
    # Context manager triggers lifespan (idempotent init_db) and gives each
    # test a fresh cookie jar.
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture()
def unique_email() -> str:
    return f"user_{uuid.uuid4().hex}@example.com"



@pytest.fixture()
def db_session():
    connection = engine.connect()
    trans = connection.begin()
    session = SessionLocal(bind=connection)
    try:
        yield session
    finally:
        session.close()
        trans.rollback()
        connection.close()