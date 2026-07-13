"""Fraud detection (§9 Step 8 threshold + Step 8b IsolationForest) — DETECTION ONLY.

Contract UNCHANGED from Step 8:
    flag_if_suspicious(db, license_key_id, ip_address) -> bool
Never raises, never blocks, never alters the caller's transaction outcome.

Step 8b: if a trained IsolationForest is available (file + valid sidecar,
trained on >= FRAUD_MODEL_MIN_TRAINING_SAMPLES samples) score the key's feature
vector with it; otherwise — missing/corrupt/under-trained model or ANY
model/inference error — fall back to the EXACT Step 8 distinct-IP threshold.
The model loads once (lazy, cached), never per request.
"""
from __future__ import annotations

import json
import logging
import os
from datetime import datetime, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.ml.feature_extraction import extract_features
from app.models.audit_log import AuditLog

try:  # hard dep (requirements.txt) but guarded so a bad import can't break the app
    import joblib
except Exception:  # pragma: no cover
    joblib = None

logger = logging.getLogger("securevault.fraud")

_cache: dict = {"path": None, "loaded": False, "model": None, "meta": None}


def sidecar_path(model_path: str) -> str:
    return model_path + ".meta.json"


def reset_model_cache() -> None:
    """Force a reload on next use (tests)."""
    _cache.update(path=None, loaded=False, model=None, meta=None)


def _load_model(path: str):
    """Return (model, meta) or (None, None). Never raises."""
    if joblib is None:
        return None, None
    try:
        if not os.path.exists(path) or not os.path.exists(sidecar_path(path)):
            return None, None
        with open(sidecar_path(path)) as fh:
            meta = json.load(fh)
        model = joblib.load(path)
        return model, meta
    except Exception:  # noqa: BLE001
        logger.exception("failed to load fraud model at %s; using threshold fallback", path)
        return None, None


def _get_model():
    path = settings.FRAUD_MODEL_PATH
    if _cache["loaded"] and _cache["path"] == path:
        return _cache["model"], _cache["meta"]
    model, meta = _load_model(path)
    _cache.update(path=path, loaded=True, model=model, meta=meta)
    if model is not None:
        logger.info("fraud model loaded from %s (samples=%s)", path, (meta or {}).get("sample_count"))
    return model, meta


def _model_is_usable(model, meta) -> bool:
    return (
        model is not None
        and isinstance(meta, dict)
        and meta.get("sample_count", 0) >= settings.FRAUD_MODEL_MIN_TRAINING_SAMPLES
    )


def _flag_with_model(db, license_key_id, ip_address, model, meta) -> bool:
    with db.begin_nested():  # SAVEPOINT — feature SELECTs can't poison verify's txn
        features = extract_features(db, license_key_id)
    prediction = int(model.predict([features])[0])        # -1 anomaly, 1 normal
    score = float(model.decision_function([features])[0])  # lower = more anomalous
    if prediction == -1:
        logger.warning(
            "FRAUD_FLAG(model) license_key_id=%s anomaly_score=%.4f latest_ip=%s samples=%s",
            license_key_id, score, ip_address, meta.get("sample_count"),
        )
        return True
    return False


def _flag_with_threshold(db, license_key_id, ip_address) -> bool:
    # EXACT Step 8 logic (unchanged) — the fallback path.
    cutoff = datetime.now(timezone.utc) - timedelta(hours=settings.FRAUD_WINDOW_HOURS)
    try:
        with db.begin_nested():
            distinct_ips = db.execute(
                select(func.count(func.distinct(AuditLog.ip_address)))
                .where(AuditLog.license_key_id == license_key_id)
                .where(AuditLog.created_at > cutoff)
            ).scalar_one()
    except Exception:  # noqa: BLE001 - monitoring hook must never break a verify
        logger.exception(
            "fraud check errored for license_key_id=%s (ignored, non-blocking)",
            license_key_id,
        )
        return False
    if distinct_ips >= settings.FRAUD_DISTINCT_IP_THRESHOLD:
        logger.warning(
            "FRAUD_FLAG license_key_id=%s distinct_ips=%d window_h=%d threshold=%d latest_ip=%s",
            license_key_id, distinct_ips, settings.FRAUD_WINDOW_HOURS,
            settings.FRAUD_DISTINCT_IP_THRESHOLD, ip_address,
        )
        return True
    return False


def flag_if_suspicious(db: Session, license_key_id, ip_address) -> bool:
    """Detection-only fraud check: ML model when usable, else Step 8 threshold."""
    if license_key_id is None:
        return False
    try:
        model, meta = _get_model()
        if _model_is_usable(model, meta):
            return _flag_with_model(db, license_key_id, ip_address, model, meta)
    except Exception:  # noqa: BLE001 - ANY model/inference error -> fall back, never propagate
        logger.exception(
            "fraud model path errored for license_key_id=%s; falling back to threshold",
            license_key_id,
        )
    return _flag_with_threshold(db, license_key_id, ip_address)
