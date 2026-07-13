"""Offline trainer for the fraud IsolationForest (§9 Step 8b).

MANUAL / scheduled command — NOT part of app startup:
    docker-compose exec api python -m scripts.train_fraud_model

Pulls audit_logs, builds one feature vector per license key, fits an
IsolationForest, serializes it with joblib, and writes a JSON sidecar
(trained_at, sample_count, contamination, feature names) next to it.
"""
from __future__ import annotations

import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import joblib  # noqa: E402
from sklearn.ensemble import IsolationForest  # noqa: E402
from sqlalchemy import select  # noqa: E402

from app.core.config import settings  # noqa: E402
from app.core.database import SessionLocal  # noqa: E402
from app.ml.feature_extraction import FEATURE_NAMES, extract_features  # noqa: E402
from app.models.audit_log import AuditLog  # noqa: E402
from app.services.fraud_service import sidecar_path  # noqa: E402  (single source of truth)


def train_model(db, *, model_path=None, contamination=None, license_key_ids=None) -> dict:
    model_path = model_path or settings.FRAUD_MODEL_PATH
    contamination = settings.FRAUD_MODEL_CONTAMINATION if contamination is None else contamination
    if license_key_ids is None:
        license_key_ids = [
            r[0] for r in db.execute(
                select(AuditLog.license_key_id)
                .where(AuditLog.license_key_id.isnot(None))
                .distinct()
            ).all()
        ]
    X = [extract_features(db, kid) for kid in license_key_ids]
    if not X:
        raise ValueError("No audit_logs data to train on.")

    model = IsolationForest(n_estimators=100, contamination=contamination, random_state=42)
    model.fit(X)

    os.makedirs(os.path.dirname(os.path.abspath(model_path)) or ".", exist_ok=True)
    joblib.dump(model, model_path)
    meta = {
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "sample_count": len(X),
        "contamination": contamination,
        "n_features": len(FEATURE_NAMES),
        "feature_names": FEATURE_NAMES,
    }
    with open(sidecar_path(model_path), "w") as fh:
        json.dump(meta, fh, indent=2)
    return meta


def main() -> None:
    db = SessionLocal()
    try:
        meta = train_model(db)
        print("=== fraud model trained ===")
        print(f"model_path:    {settings.FRAUD_MODEL_PATH}")
        print(f"sample_count:  {meta['sample_count']}")
        print(f"contamination: {meta['contamination']}")
        print(f"trained_at:    {meta['trained_at']}")
    finally:
        db.close()


if __name__ == "__main__":
    main()
