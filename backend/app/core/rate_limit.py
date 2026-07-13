"""In-memory sliding-window rate limiter for /auth/login (§7).

5 attempts per identifier (IP) per 15 minutes. Per-process and in-memory:
it resets on restart, which §7 explicitly accepts as a v1 tradeoff. Thread
safe so it behaves correctly under uvicorn's threadpool for sync routes.
"""

from __future__ import annotations

import threading
import time

from app.core.config import settings

_lock = threading.Lock()
_attempts: dict[str, list[float]] = {}


def _window_seconds() -> float:
    return settings.LOGIN_RATE_LIMIT_WINDOW_MINUTES * 60.0


def is_allowed(identifier: str, max_attempts: int | None = None) -> bool:
    """Return True if this attempt is within budget, recording it if so.

    Returns False once ``max_attempts`` (default LOGIN_RATE_LIMIT_MAX_ATTEMPTS)
    have occurred inside the sliding window; a blocked attempt is not recorded
    (it cannot extend the window indefinitely).
    """
    if max_attempts is None:
        max_attempts = settings.LOGIN_RATE_LIMIT_MAX_ATTEMPTS
    now = time.monotonic()
    cutoff = now - _window_seconds()
    with _lock:
        bucket = [t for t in _attempts.get(identifier, []) if t >= cutoff]
        if len(bucket) >= max_attempts:
            _attempts[identifier] = bucket
            return False
        bucket.append(now)
        _attempts[identifier] = bucket
        return True


def reset() -> None:
    """Clear all recorded attempts (used by tests for isolation)."""
    with _lock:
        _attempts.clear()
