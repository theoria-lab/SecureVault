"""Database wiring — sync SQLAlchemy only (IMPLEMENTATION_PLAN.md §2).

No async engine, no async sessions, no ``async def`` DB access anywhere.
"""

from __future__ import annotations

from collections.abc import Generator

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.core.config import settings

# pool_pre_ping avoids handing out dead connections after Postgres restarts.
engine = create_engine(settings.DATABASE_URL, pool_pre_ping=True, future=True)

SessionLocal = sessionmaker(
    bind=engine,
    class_=Session,
    autoflush=False,
    autocommit=False,
    expire_on_commit=False,
)


class Base(DeclarativeBase):
    """Declarative base for all ORM models."""


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency yielding a sync Session, always closed afterwards."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
