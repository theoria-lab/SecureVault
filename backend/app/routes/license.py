"""License verify/confirm-decrypt routes (§5). Thin; delegates to key_service.

Authenticated by the license key itself (key_string + HWID per §5), not a user
JWT — the buyer's decrypt client is not a logged-in session. ``ip_address`` is
read from the request, never trusted from the body (§5).
"""

from __future__ import annotations

import ipaddress

from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.exceptions import APIException
from app.schemas.license import ConfirmDecryptRequest, VerifyRequest, VerifyResponse
from app.services import key_service

router = APIRouter(prefix="/license", tags=["license"])


def _client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    candidate = (
        forwarded.split(",")[0].strip()
        if forwarded
        else (request.client.host if request.client else "")
    )
    try:
        ipaddress.ip_address(candidate)
        return candidate
    except ValueError:
        return "127.0.0.1"


@router.post("/verify", response_model=VerifyResponse)
def verify(
    payload: VerifyRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> VerifyResponse:
    result = key_service.verify_license_key(
        db,
        key_string=payload.key_string,
        file_id=payload.file_id,
        hwid_hash=payload.hwid_hash,
        ip_address=_client_ip(request),
    )
    if not result.ok:
        raise APIException(
            status_code=result.http_status,
            error_code=result.error_code,
            message=result.message,
        )
    return VerifyResponse(
        decrypt_token=result.decrypt_token,
        decryption_key_material=result.decryption_key_material,
        expires_at=result.expires_at,
        uses_remaining=result.uses_remaining,
    )


@router.post("/confirm-decrypt")
def confirm_decrypt(
    payload: ConfirmDecryptRequest,
    request: Request,
    db: Session = Depends(get_db),
) -> dict[str, str]:
    result = key_service.confirm_decrypt(
        db, decrypt_token=payload.decrypt_token, ip_address=_client_ip(request)
    )
    if not result.ok:
        raise APIException(
            status_code=result.http_status,
            error_code=result.error_code,
            message=result.message,
        )
    return {"status": "confirmed"}
