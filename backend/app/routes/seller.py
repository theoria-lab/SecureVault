"""Seller routes (Step 2): list + register file metadata.

Auth uses the existing ``get_current_user`` (no role dependency yet, per plan).
No plaintext/upload handling — ``storage_key`` is a plain string reference and
``declared_hash`` is stored as-is (independent hash verification is a later step).
"""

from __future__ import annotations

import re
import secrets
from decimal import Decimal
from pathlib import Path

from fastapi import APIRouter, Depends, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import KEY_PACKS, KEY_PACKS_BY_ID, settings
from app.core.database import get_db
from app.core.deps import get_current_user
from app.exceptions import APIException, ErrorCode
from app.models.encrypted_file import EncryptedFile
from app.models.transaction import Transaction, TransactionStatus
from app.models.user import User
from app.schemas.seller import (
    BuyPackRequest,
    BuyPackResponse,
    FileCreateRequest,
    FileListingResponse,
    KeyPackOption,
    KeysRemainingResponse,
    UploadUrlResponse,
)
from app.services import payment_service, storage_service

router = APIRouter(prefix="/seller", tags=["seller"])


@router.get("/files", response_model=list[FileListingResponse])
def list_files(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[EncryptedFile]:
    files = (
        db.execute(
            select(EncryptedFile)
            .where(EncryptedFile.seller_id == current_user.id)
            .order_by(EncryptedFile.created_at.desc())
        )
        .scalars()
        .all()
    )
    return list(files)


@router.post(
    "/files",
    response_model=FileListingResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_file(
    payload: FileCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> EncryptedFile:
    encrypted_file = EncryptedFile(
        seller_id=current_user.id,
        title=payload.title,
        storage_key=payload.storage_key,
        file_hash_sha256=payload.declared_hash,
        price=Decimal(str(payload.price)),
    )
    db.add(encrypted_file)
    db.commit()
    db.refresh(encrypted_file)
    return encrypted_file




@router.get("/key-packs", response_model=list[KeyPackOption])
def key_packs() -> list[KeyPackOption]:
    # Catalog of purchasable key-pack tiers (§9 Step 6). Auth not required — it
    # is a public price list the seller UI renders before checkout.
    return [
        KeyPackOption(id=p.id, label=p.label, credits=p.credits, price=float(p.price))
        for p in KEY_PACKS
    ]


@router.post("/buy-pack", response_model=BuyPackResponse)
def buy_pack(
    payload: BuyPackRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BuyPackResponse:
    # Prepaid credit top-up (§9 Step 6). The chosen pack fixes both the charge
    # and the credits granted on capture; buyer_id = the purchasing user, file_id
    # is NULL (per §4). credits_granted is persisted so the webhook grants exactly
    # this pack's credits regardless of any later catalog/price change.
    pack = KEY_PACKS_BY_ID.get(payload.pack_id)
    if pack is None:
        raise APIException(
            status_code=400,
            error_code=ErrorCode.VALIDATION_ERROR.value,
            message="Unknown key pack.",
        )
    amount_paise = int(pack.price * 100)
    order_id = payment_service.create_order(amount_paise, f"pack_{secrets.token_hex(8)}")
    txn = Transaction(
        buyer_id=current_user.id,
        file_id=None,
        amount=pack.price,
        credits_granted=pack.credits,
        status=TransactionStatus.created,
        razorpay_order_id=order_id,
    )
    db.add(txn)
    db.commit()
    return BuyPackResponse(
        razorpay_order_id=order_id,
        amount=float(pack.price),
        credits=pack.credits,
        pack_id=pack.id,
    )



@router.post("/upload-url", response_model=UploadUrlResponse)
def upload_url(current_user: User = Depends(get_current_user)) -> UploadUrlResponse:
    # Auth required (same get_current_user pattern, no role check yet). Generates
    # a fresh storage_key and asks the storage backend for an upload target. Does
    # NOT create an EncryptedFile row — that stays in POST /seller/files.
    storage_key = secrets.token_urlsafe(16)
    target = storage_service.generate_upload_target(storage_key)
    return UploadUrlResponse(upload_url=target["upload_url"], storage_key=target["storage_key"])


@router.get("/keys-remaining", response_model=KeysRemainingResponse)
def keys_remaining(current_user: User = Depends(get_current_user)) -> KeysRemainingResponse:
    return KeysRemainingResponse(keys_remaining=current_user.keys_remaining)


# Strict key format (matches secrets.token_urlsafe output) — prevents path traversal.
_STORAGE_KEY_RE = re.compile(r"^[A-Za-z0-9_-]{1,128}$")

if settings.STORAGE_BACKEND == "local":

    @router.put("/upload-raw/{storage_key}")
    async def upload_raw_dev(storage_key: str, request: Request) -> dict:
        """DEV-ONLY stand-in for a real object-storage (S3/R2) pre-signed PUT.

        NOT FOR PRODUCTION. Writes the raw request body to STORAGE_LOCAL_DIR on
        local disk. It is intentionally UNauthenticated to mirror a pre-signed
        URL (the URL itself is the capability); the storage_key is strictly
        validated so it can never escape STORAGE_LOCAL_DIR (no path traversal).
        Only registered when STORAGE_BACKEND == "local".
        """
        if not _STORAGE_KEY_RE.fullmatch(storage_key):
            raise APIException(
                status_code=400,
                error_code=ErrorCode.VALIDATION_ERROR.value,
                message="Invalid storage key.",
            )
        body = await request.body()
        target_dir = Path(settings.STORAGE_LOCAL_DIR)
        target_dir.mkdir(parents=True, exist_ok=True)
        (target_dir / storage_key).write_bytes(body)
        return {"status": "stored", "storage_key": storage_key, "bytes": len(body)}