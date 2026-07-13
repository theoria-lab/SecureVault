"""§9 Step 9 — seller upload pipeline (upload-url, keys-remaining, dev upload-raw)."""
from __future__ import annotations

import os
import uuid
from pathlib import Path

from sqlalchemy import select

from app.core.config import settings
from app.core.database import SessionLocal
from app.models.user import User


def _register(client):
    email = f"seller_{uuid.uuid4().hex}@example.com"
    r = client.post("/auth/register", json={"email": email, "password": "Sup3rSecret!"})
    assert r.status_code == 201
    db = SessionLocal()
    try:
        uid = db.execute(select(User.id).where(User.email == email)).scalar_one()
    finally:
        db.close()
    return {"Authorization": f"Bearer {r.json()['access_token']}"}, uid


def test_upload_url_returns_key_and_url(client):
    headers, _ = _register(client)
    r1 = client.post("/seller/upload-url", headers=headers)
    assert r1.status_code == 200, r1.text
    b1 = r1.json()
    assert set(b1) == {"upload_url", "storage_key"}
    assert b1["storage_key"]
    assert b1["upload_url"].endswith(b1["storage_key"])
    b2 = client.post("/seller/upload-url", headers=headers).json()
    assert b2["storage_key"] != b1["storage_key"]  # unique per call


def test_upload_url_requires_auth(client):
    assert client.post("/seller/upload-url").status_code == 401


def test_keys_remaining_reflects_db(client):
    headers, uid = _register(client)
    r = client.get("/seller/keys-remaining", headers=headers)
    assert r.status_code == 200
    assert r.json() == {"keys_remaining": 0}
    db = SessionLocal()
    try:
        u = db.get(User, uid)
        u.keys_remaining = 42
        db.commit()
    finally:
        db.close()
    assert client.get("/seller/keys-remaining", headers=headers).json() == {"keys_remaining": 42}


def test_keys_remaining_requires_auth(client):
    assert client.get("/seller/keys-remaining").status_code == 401


def test_upload_roundtrip_local_backend(client):
    headers, _ = _register(client)
    key = client.post("/seller/upload-url", headers=headers).json()["storage_key"]
    payload = b"hello-securevault-" + os.urandom(8)
    r = client.put(f"/seller/upload-raw/{key}", content=payload)
    assert r.status_code == 200, r.text
    dest = Path(settings.STORAGE_LOCAL_DIR) / key
    try:
        assert dest.exists()
        assert dest.read_bytes() == payload
    finally:
        if dest.exists():
            dest.unlink()


def test_upload_raw_rejects_bad_storage_key(client):
    # A key containing '.' fails the strict allowlist -> 400, nothing written.
    r = client.put("/seller/upload-raw/bad.key", content=b"x")
    assert r.status_code == 400
    assert r.json()["error_code"] == "VALIDATION_ERROR"
