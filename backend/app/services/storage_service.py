"""Storage abstraction (§9 Step 9) — clean seam over the upload target.

``generate_upload_target(storage_key)`` returns whatever the frontend needs to
upload the bytes. The backend is chosen by ``settings.STORAGE_BACKEND``:

  * "local" (dev): a URL to PUT against (the dev-only /seller/upload-raw/{key}
    route) plus an expiry. NOT production storage.
  * "s3": placeholder that raises NotImplementedError. Real S3/R2 presigned-PUT
    generation goes here later — swapping the backend needs NO route changes.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

from app.core.config import settings


def generate_upload_target(storage_key: str) -> dict:
    backend = settings.STORAGE_BACKEND
    if backend == "local":
        expires_at = datetime.now(timezone.utc) + timedelta(
            seconds=settings.STORAGE_UPLOAD_URL_TTL_SECONDS
        )
        return {
            "upload_url": f"/seller/upload-raw/{storage_key}",
            "storage_key": storage_key,
            "expires_at": expires_at.isoformat(),
        }
    if backend == "s3":
        raise NotImplementedError(
            "STORAGE_BACKEND='s3' is not implemented yet. Implement presigned-PUT "
            "generation here (e.g. boto3 generate_presigned_url); no route changes needed."
        )
    raise NotImplementedError(f"Unknown STORAGE_BACKEND {backend!r}.")
