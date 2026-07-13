"""§9 Step 8b — fraud IsolationForest model + threshold fallback."""
from __future__ import annotations

import os
import uuid
from datetime import datetime, timedelta, timezone
from decimal import Decimal

import joblib

from app.core.config import settings
from app.core.database import SessionLocal
from app.core.security import hash_password
from app.ml.feature_extraction import FEATURE_NAMES, extract_features
from app.models.audit_log import AuditAction, AuditLog, AuditResult
from app.models.encrypted_file import EncryptedFile
from app.models.license_key import KeyStatus, LicenseKey
from app.models.user import User, UserRole
from app.services import fraud_service, key_service
from scripts.train_fraud_model import train_model


def _make_key():
    db = SessionLocal()
    try:
        seller = User(email=f"s_{uuid.uuid4().hex}@ex.com", password_hash=hash_password("xxxxxxxxxx"), role=UserRole.seller)
        buyer = User(email=f"b_{uuid.uuid4().hex}@ex.com", password_hash=hash_password("xxxxxxxxxx"), role=UserRole.buyer)
        db.add_all([seller, buyer])
        db.flush()
        ef = EncryptedFile(seller_id=seller.id, title="t", storage_key="k", file_hash_sha256="h", price=Decimal("1.00"))
        db.add(ef)
        db.flush()
        key = LicenseKey(
            key_string=key_service.generate_unique_key_string(db),
            file_id=ef.id,
            buyer_id=buyer.id,
            uses_remaining=3,
            status=KeyStatus.active,
        )
        db.add(key)
        db.commit()
        return {"key_id": key.id, "key_string": key.key_string, "file_id": ef.id}
    finally:
        db.close()


def _add_row(key_id, ip, *, created_at=None, result=AuditResult.success, hwid=None):
    db = SessionLocal()
    try:
        row = AuditLog(
            license_key_id=key_id,
            attempted_key_string=None,
            ip_address=ip,
            hwid_hash=hwid,
            action=AuditAction.verify_attempt,
            result=result,
        )
        if created_at is not None:
            row.created_at = created_at
        db.add(row)
        db.commit()
    finally:
        db.close()


def _add_ips(key_id, ips, *, result=AuditResult.success):
    db = SessionLocal()
    try:
        for ip in ips:
            db.add(
                AuditLog(
                    license_key_id=key_id,
                    attempted_key_string=None,
                    ip_address=ip,
                    hwid_hash=None,
                    action=AuditAction.verify_attempt,
                    result=result,
                )
            )
        db.commit()
    finally:
        db.close()


# ---------------------------------------------------------------- feature_extraction
def test_extract_features_shape_and_values():
    k = _make_key()
    now = datetime.now(timezone.utc)
    _add_row(k["key_id"], "1.1.1.1", created_at=now - timedelta(minutes=10), hwid="h1", result=AuditResult.success)
    _add_row(k["key_id"], "1.1.1.2", created_at=now - timedelta(minutes=5), hwid="h2", result=AuditResult.success)
    _add_row(k["key_id"], "1.1.1.1", created_at=now - timedelta(minutes=1), hwid="h1", result=AuditResult.invalid_key)
    db = SessionLocal()
    try:
        vec = extract_features(db, k["key_id"])
    finally:
        db.close()
    assert len(vec) == len(FEATURE_NAMES) == 11
    d = dict(zip(FEATURE_NAMES, vec))
    assert d["ip_count_1h"] == 2
    assert d["attempt_count_1h"] == 3
    assert d["hwid_count_1h"] == 2
    assert abs(d["success_ratio_1h"] - 2 / 3) < 1e-6
    assert -1.0 <= d["hour_sin"] <= 1.0
    assert -1.0 <= d["hour_cos"] <= 1.0


def test_extract_features_windows():
    k = _make_key()
    now = datetime.now(timezone.utc)
    _add_row(k["key_id"], "2.0.0.1", created_at=now - timedelta(hours=5))
    _add_row(k["key_id"], "2.0.0.2", created_at=now - timedelta(minutes=10))
    db = SessionLocal()
    try:
        vec = extract_features(db, k["key_id"])
    finally:
        db.close()
    d = dict(zip(FEATURE_NAMES, vec))
    assert d["attempt_count_1h"] == 1
    assert d["attempt_count_24h"] == 2
    assert d["ip_count_1h"] == 1
    assert d["ip_count_24h"] == 2


def test_extract_features_no_history_returns_zeros():
    k = _make_key()
    db = SessionLocal()
    try:
        vec = extract_features(db, k["key_id"])
    finally:
        db.close()
    assert len(vec) == 11
    d = dict(zip(FEATURE_NAMES, vec))
    assert d["ip_count_1h"] == 0.0
    assert d["attempt_count_1h"] == 0.0
    assert d["attempt_count_24h"] == 0.0
    assert d["seconds_since_prev_attempt"] == 86400.0


# ---------------------------------------------------------------- training
def test_train_produces_loadable_model(tmp_path):
    ids = []
    for _ in range(30):
        k = _make_key()
        _add_ips(k["key_id"], ["9.0.0.1"])
        ids.append(k["key_id"])
    model_path = str(tmp_path / "m.joblib")
    db = SessionLocal()
    try:
        meta = train_model(db, model_path=model_path, contamination=0.1, license_key_ids=ids)
    finally:
        db.close()
    assert os.path.exists(model_path)
    assert os.path.exists(model_path + ".meta.json")
    model = joblib.load(model_path)
    assert model.predict([[0.0] * len(FEATURE_NAMES)]).shape == (1,)
    assert meta["sample_count"] == 30
    assert meta["contamination"] == 0.1
    assert "trained_at" in meta


# ---------------------------------------------------------------- model scoring
def test_model_flags_anomalous_true_normal_false(tmp_path, monkeypatch):
    fraud_service.reset_model_cache()
    ids = []
    for _ in range(40):  # normal cluster: 1 distinct IP, 2 attempts
        k = _make_key()
        _add_ips(k["key_id"], ["10.9.0.1", "10.9.0.1"])
        ids.append(k["key_id"])
    for _ in range(5):  # anomalous: 25 distinct IPs
        k = _make_key()
        _add_ips(k["key_id"], [f"172.16.0.{i}" for i in range(1, 26)])
        ids.append(k["key_id"])
    model_path = str(tmp_path / "m.joblib")
    db = SessionLocal()
    try:
        train_model(db, model_path=model_path, contamination=0.1, license_key_ids=ids)
    finally:
        db.close()
    monkeypatch.setattr(settings, "FRAUD_MODEL_PATH", model_path)
    monkeypatch.setattr(settings, "FRAUD_MODEL_MIN_TRAINING_SAMPLES", 10)
    fraud_service.reset_model_cache()

    normal_key = _make_key()
    _add_ips(normal_key["key_id"], ["10.9.0.1", "10.9.0.1"])
    anomalous_key = _make_key()
    _add_ips(anomalous_key["key_id"], [f"192.168.0.{i}" for i in range(1, 31)])  # 30 distinct (more extreme)

    db = SessionLocal()
    try:
        normal = fraud_service.flag_if_suspicious(db, normal_key["key_id"], "10.9.0.1")
        anomalous = fraud_service.flag_if_suspicious(db, anomalous_key["key_id"], "192.168.0.1")
    finally:
        db.close()
    assert normal is False
    assert anomalous is True


def test_model_loaded_once_not_per_request(tmp_path, monkeypatch):
    fraud_service.reset_model_cache()
    ids = []
    for _ in range(12):
        k = _make_key()
        _add_ips(k["key_id"], ["11.0.0.1"])
        ids.append(k["key_id"])
    model_path = str(tmp_path / "m.joblib")
    db = SessionLocal()
    try:
        train_model(db, model_path=model_path, contamination=0.1, license_key_ids=ids)
    finally:
        db.close()
    monkeypatch.setattr(settings, "FRAUD_MODEL_PATH", model_path)
    monkeypatch.setattr(settings, "FRAUD_MODEL_MIN_TRAINING_SAMPLES", 5)
    fraud_service.reset_model_cache()

    calls = {"n": 0}
    real_load = fraud_service._load_model

    def _spy(path):
        calls["n"] += 1
        return real_load(path)

    monkeypatch.setattr(fraud_service, "_load_model", _spy)

    k = _make_key()
    _add_ips(k["key_id"], ["11.0.0.9"])
    db = SessionLocal()
    try:
        fraud_service.flag_if_suspicious(db, k["key_id"], "11.0.0.9")
        fraud_service.flag_if_suspicious(db, k["key_id"], "11.0.0.9")
    finally:
        db.close()
    assert calls["n"] == 1  # loaded once, cached thereafter (not per-request)


# ---------------------------------------------------------------- fallback
def test_fallback_when_model_absent_matches_step8(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "FRAUD_MODEL_PATH", str(tmp_path / "nope.joblib"))
    fraud_service.reset_model_cache()
    k = _make_key()
    _add_ips(k["key_id"], [f"7.0.0.{i}" for i in range(1, 6)])  # 5 distinct -> threshold True
    k2 = _make_key()
    _add_ips(k2["key_id"], [f"7.1.0.{i}" for i in range(1, 4)])  # 3 distinct -> False
    db = SessionLocal()
    try:
        assert fraud_service.flag_if_suspicious(db, k["key_id"], "7.0.0.9") is True
        assert fraud_service.flag_if_suspicious(db, k2["key_id"], "7.1.0.9") is False
    finally:
        db.close()


def test_fallback_when_model_under_min_samples(tmp_path, monkeypatch):
    ids = []
    for _ in range(3):
        k = _make_key()
        _add_ips(k["key_id"], ["8.0.0.1"])
        ids.append(k["key_id"])
    model_path = str(tmp_path / "small.joblib")
    db = SessionLocal()
    try:
        meta = train_model(db, model_path=model_path, contamination=0.1, license_key_ids=ids)
    finally:
        db.close()
    assert meta["sample_count"] == 3
    monkeypatch.setattr(settings, "FRAUD_MODEL_PATH", model_path)
    # default FRAUD_MODEL_MIN_TRAINING_SAMPLES = 500 > 3 -> fallback to threshold
    fraud_service.reset_model_cache()
    k = _make_key()
    _add_ips(k["key_id"], [f"8.9.0.{i}" for i in range(1, 6)])  # 5 distinct
    db = SessionLocal()
    try:
        assert fraud_service.flag_if_suspicious(db, k["key_id"], "8.9.0.9") is True
    finally:
        db.close()
