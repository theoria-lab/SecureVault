Implement §9 Step 9 — seller upload pipeline: POST /seller/upload-url and GET /seller/keys-remaining. Steps 1–8b are done and verified — do not touch license.py, key_service.py, fraud_service.py, or any existing passing test.
Context/decision to make explicit in the response: no cloud storage (S3/R2) credentials are configured yet. Build a local-disk-based storage backend for dev, behind a clean abstraction, so this can later be swapped for real S3/R2 via config alone — no route or business-logic changes required when that swap happens. Flag this decision in your summary, don't silently assume cloud storage exists.
Do not modify: app/routes/seller.py's existing list_files, create_file, buy_pack functions — only add new routes alongside them. Do not modify EncryptedFile's existing columns.
Scope:

app/services/storage_service.py — new file. A small abstraction: generate_upload_target(storage_key: str) -> dict returning whatever the frontend needs to perform the upload (for the local backend: a URL to PUT against, e.g. /seller/upload-raw/{storage_key}, plus an expiry). Gate behind settings.STORAGE_BACKEND ("local" for now; "s3" as an unimplemented placeholder that raises NotImplementedError with a clear message — don't build fake S3 logic, just leave the seam).
app/core/config.py — add STORAGE_BACKEND: str = "local", STORAGE_LOCAL_DIR: str = "storage/uploads", STORAGE_UPLOAD_URL_TTL_SECONDS: int = 900.
app/routes/seller.py — add two new routes:

POST /seller/upload-url — auth required (get_current_user, same as existing routes, no role check yet, matching the current file's pattern). Generates a new storage_key (e.g. secrets.token_urlsafe(16)), calls storage_service.generate_upload_target, returns { "upload_url": ..., "storage_key": ... } matching the existing openapi.yaml shape for this endpoint. Does NOT create an EncryptedFile row — that still happens via the existing POST /seller/files once the seller has the storage_key in hand.
GET /seller/keys-remaining — auth required, returns { "keys_remaining": current_user.keys_remaining } directly from the DB user, no computation needed.
(Local-backend-only, dev convenience) PUT /seller/upload-raw/{storage_key} — accepts raw bytes, writes them to STORAGE_LOCAL_DIR/{storage_key} on disk. This route only needs to exist when STORAGE_BACKEND == "local"; document clearly in a comment that this is a dev-only stand-in for a real object-storage PUT and is not meant for production use as-is.


app/schemas/seller.py — add response/request schemas for the two new routes matching openapi.yaml's existing definitions for /seller/upload-url and /seller/keys-remaining (check the file for the exact shape already documented there — don't invent new field names).

Tests:

tests/test_seller_upload.py: POST /seller/upload-url returns a storage_key and an upload_url; the storage_key is unique across repeated calls; GET /seller/keys-remaining returns the correct value for a seeded user and updates correctly if keys_remaining changes in the DB.
A round-trip test (local backend only): call /seller/upload-url, PUT bytes to the returned dev-upload endpoint, confirm the file exists on disk at the expected path.
Regression: full existing suite still green, no changes to any existing test's outcome.

Definition of done: both new endpoints match openapi.yaml's documented shapes exactly; the storage abstraction is clean enough that switching STORAGE_BACKEND to "s3" later requires no route changes (only implementing generate_upload_target's s3 branch); full suite green with no regressions. Report: which storage backend is active by default, where uploaded files land on disk, and confirm this is explicitly a dev-only implementation that needs real S3/R2 wiring before production.