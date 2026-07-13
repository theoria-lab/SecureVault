"""Tests for /seller/files (Step 2)."""

from __future__ import annotations

import uuid

_VALID = {
    "title": "My Encrypted File",
    "price": 9.99,
    "storage_key": "dev/x.vault",
    "declared_hash": "abc123",
}


def _auth_headers(client, email=None):
    email = email or f"seller_{uuid.uuid4().hex}@example.com"
    r = client.post("/auth/register", json={"email": email, "password": "Sup3rSecret!"})
    assert r.status_code == 201, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def test_create_file_success(client):
    h = _auth_headers(client)
    r = client.post("/seller/files", json=_VALID, headers=h)
    assert r.status_code == 201, r.text
    body = r.json()
    assert set(body.keys()) == {
        "id",
        "title",
        "price",
        "default_uses_per_key",
        "seller_id",
        "is_active",
        "created_at",
    }
    assert body["title"] == _VALID["title"]
    assert body["price"] == 9.99
    assert body["default_uses_per_key"] == 3
    assert body["is_active"] is True


def test_create_file_requires_auth(client):
    r = client.post("/seller/files", json=_VALID)
    assert r.status_code == 401
    assert r.json()["error_code"] == "UNAUTHORIZED"


def test_list_files_requires_auth(client):
    r = client.get("/seller/files")
    assert r.status_code == 401


def test_list_returns_only_own_files(client):
    ha = _auth_headers(client)
    hb = _auth_headers(client)
    client.post("/seller/files", json={**_VALID, "title": "A1"}, headers=ha)
    client.post("/seller/files", json={**_VALID, "title": "A2"}, headers=ha)
    client.post("/seller/files", json={**_VALID, "title": "B1"}, headers=hb)
    ra = client.get("/seller/files", headers=ha)
    rb = client.get("/seller/files", headers=hb)
    assert ra.status_code == 200 and rb.status_code == 200
    assert sorted(f["title"] for f in ra.json()) == ["A1", "A2"]
    assert sorted(f["title"] for f in rb.json()) == ["B1"]
    sid_a = ra.json()[0]["seller_id"]
    assert all(f["seller_id"] != sid_a for f in rb.json())


def test_create_file_validation_error(client):
    h = _auth_headers(client)
    r = client.post("/seller/files", json={"title": "x", "price": 1.0}, headers=h)
    assert r.status_code == 400
    assert r.json()["error_code"] == "VALIDATION_ERROR"


def test_created_file_appears_in_list(client):
    h = _auth_headers(client)
    fid = client.post(
        "/seller/files", json={**_VALID, "title": "Findable"}, headers=h
    ).json()["id"]
    lr = client.get("/seller/files", headers=h)
    assert fid in [f["id"] for f in lr.json()]
