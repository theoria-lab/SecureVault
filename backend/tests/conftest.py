"""Test fixtures.

Runs against a DEDICATED PostgreSQL database (``<db>_test``) so the suite never
touches dev/prod data. We point ``DATABASE_URL`` at the test DB (creating it on
demand) BEFORE importing anything that builds the SQLAlchemy engine, then build
the schema with ``create_all``. Each test uses unique emails, so no cross-test
cleanup is needed; the in-memory login rate limiter is reset around every test.
"""

from __future__ import annotations

import os
import sys
import uuid
from pathlib import Path

import pytest

# Make `import app` work regardless of the pytest invocation directory.
ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

# --- Isolate the test session onto a dedicated *_test database --------------
_DEFAULT_DB = "postgresql+psycopg2://securevault:securevault_dev_pw@db:5432/securevault"
_base_url = os.environ.get("DATABASE_URL", _DEFAULT_DB)
_base_name = _base_url.rsplit("/", 1)[-1]
if not _base_name.endswith("_test"):
    _test_name = _base_name + "_test"
    os.environ["DATABASE_URL"] = _base_url.rsplit("/", 1)[0] + "/" + _test_name

    # Create the test database if it doesn't exist yet (connect to the original
    # DB with autocommit; CREATE DATABASE can't run inside a transaction).
    import psycopg2
    from psycopg2 import sql as _sql

    try:
        _conn = psycopg2.connect(_base_url.replace("+psycopg2", ""))
        _conn.autocommit = True
        with _conn.cursor() as _cur:
            _cur.execute("SELECT 1 FROM pg_database WHERE datname = %s", (_test_name,))
            if _cur.fetchone() is None:
                _cur.execute(_sql.SQL("CREATE DATABASE {}").format(_sql.Identifier(_test_name)))
        _conn.close()
    except Exception as exc:  # pragma: no cover
        raise RuntimeError(f"Could not create/verify test DB {_test_name!r}: {exc}") from exc

from fastapi.testclient import TestClient  # noqa: E402

from app.core import rate_limit  # noqa: E402
from app.core.database import Base, SessionLocal, engine  # noqa: E402
from app.main import app, init_db  # noqa: E402

# Import every model so all tables register on Base.metadata before create_all.
# NOTE: use `from app.models import ...` (binds submodule names). Plain
# `import app.models.x` would REBIND the name `app`, shadowing the FastAPI
# instance imported above and breaking TestClient.
from app.models import (  # noqa: E402,F401
    admin_action_log,
    audit_log,
    decrypt_token,
    encrypted_file,
    license_key,
    transaction,
    user,
)


@pytest.fixture(scope="session", autouse=True)
def _prepare_database():
    init_db()  # block until the DB is reachable
    Base.metadata.create_all(bind=engine)  # build the schema in the test DB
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
