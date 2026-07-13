"""Fraud feature extraction (§9 Step 8b).

Pure, side-effect-free: given a license_key_id, read its audit_logs history and
return a FIXED-ORDER numeric feature vector (see FEATURE_NAMES) over rolling
1-hour and 24-hour windows. Used by both the offline trainer and the online
scorer, so the ordering/semantics MUST stay identical on both sides.
"""
from __future__ import annotations

import math
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.audit_log import AuditLog, AuditResult

FEATURE_NAMES = [
    "ip_count_1h", "ip_count_24h",
    "attempt_count_1h", "attempt_count_24h",
    "hwid_count_1h", "hwid_count_24h",
    "success_ratio_1h", "success_ratio_24h",
    "hour_sin", "hour_cos",
    "seconds_since_prev_attempt",
]

_SECONDS_CAP = 24 * 3600  # cap for inter-arrival gap + no-prior sentinel


def _is_success(result) -> bool:
    return getattr(result, "value", result) == AuditResult.success.value


def extract_features(db: Session, license_key_id, at: datetime | None = None) -> list[float]:
    """Fixed-order feature vector for one key. ``at`` defaults to the key's most
    recent audit row; a key with no history returns a well-formed zero/sentinel
    vector. No writes."""
    latest = db.execute(
        select(AuditLog.created_at)
        .where(AuditLog.license_key_id == license_key_id)
        .order_by(AuditLog.created_at.desc())
        .limit(1)
    ).scalar_one_or_none()

    if at is None:
        at = latest if latest is not None else datetime.now(timezone.utc)

    if latest is None:
        hour = at.hour + at.minute / 60.0
        angle = 2 * math.pi * hour / 24.0
        return [0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0,
                math.sin(angle), math.cos(angle), float(_SECONDS_CAP)]

    rows = db.execute(
        select(AuditLog.created_at, AuditLog.ip_address, AuditLog.hwid_hash, AuditLog.result)
        .where(AuditLog.license_key_id == license_key_id)
        .where(AuditLog.created_at <= at)
        .where(AuditLog.created_at > at - timedelta(hours=24))
        .order_by(AuditLog.created_at)
    ).all()

    cutoff_1h = at - timedelta(hours=1)

    def _agg(window_rows):
        ips = {r.ip_address for r in window_rows}
        hwids = {r.hwid_hash for r in window_rows if r.hwid_hash is not None}
        total = len(window_rows)
        successes = sum(1 for r in window_rows if _is_success(r.result))
        return len(ips), total, len(hwids), (successes / total if total else 0.0)

    rows_1h = [r for r in rows if r.created_at > cutoff_1h]
    ip_1h, att_1h, hw_1h, sr_1h = _agg(rows_1h)
    ip_24h, att_24h, hw_24h, sr_24h = _agg(rows)

    if len(rows) >= 2:
        gap = (rows[-1].created_at - rows[-2].created_at).total_seconds()
        gap = max(0.0, min(gap, float(_SECONDS_CAP)))
    else:
        gap = float(_SECONDS_CAP)

    hour = at.hour + at.minute / 60.0
    angle = 2 * math.pi * hour / 24.0
    return [
        float(ip_1h), float(ip_24h), float(att_1h), float(att_24h),
        float(hw_1h), float(hw_24h), float(sr_1h), float(sr_24h),
        math.sin(angle), math.cos(angle), float(gap),
    ]
