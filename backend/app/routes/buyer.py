"""Buyer routes (Step 6): marketplace browse, single listing, my-keys, purchase."""

from __future__ import annotations

import secrets
from decimal import Decimal
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user
from app.exceptions import APIException, ErrorCode
from app.models.encrypted_file import EncryptedFile
from app.models.license_key import LicenseKey
from app.models.transaction import Transaction, TransactionStatus
from app.models.user import User
from app.schemas.buyer import LicenseKeySummary, PurchaseRequest, PurchaseResponse
from app.schemas.seller import FileListingResponse
from app.services import commission_service, payment_service

router = APIRouter(prefix="/buyer", tags=["buyer"])

_PAGE_SIZE = 20


@router.get("/marketplace", response_model=list[FileListingResponse])
def marketplace(
    page: int = Query(1, ge=1),
    db: Session = Depends(get_db),
) -> list[EncryptedFile]:
    offset = (page - 1) * _PAGE_SIZE
    files = (
        db.execute(
            select(EncryptedFile)
            .where(EncryptedFile.is_active.is_(True))
            .order_by(EncryptedFile.created_at.desc(), EncryptedFile.id.desc())
            .offset(offset)
            .limit(_PAGE_SIZE)
        )
        .scalars()
        .all()
    )
    return list(files)


@router.get("/marketplace/{file_id}", response_model=FileListingResponse)
def marketplace_detail(file_id: UUID, db: Session = Depends(get_db)) -> EncryptedFile:
    file = db.get(EncryptedFile, file_id)
    if file is None or not file.is_active:
        raise APIException(
            status_code=404,
            error_code=ErrorCode.VALIDATION_ERROR.value,
            message="Listing not found.",
        )
    return file


@router.get("/my-keys", response_model=list[LicenseKeySummary])
def my_keys(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[LicenseKey]:
    keys = (
        db.execute(
            select(LicenseKey)
            .where(LicenseKey.buyer_id == current_user.id)
            .order_by(LicenseKey.issued_at.desc())
        )
        .scalars()
        .all()
    )
    return list(keys)


@router.post("/purchase", response_model=PurchaseResponse)
def purchase(
    payload: PurchaseRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PurchaseResponse:
    file = db.get(EncryptedFile, payload.file_id)
    if file is None or not file.is_active:
        raise APIException(
            status_code=404,
            error_code=ErrorCode.VALIDATION_ERROR.value,
            message="File not found or not available for purchase.",
        )
    # Block BEFORE payment: never take money for an unfulfillable sale (§9 Step 6).
    seller = db.get(User, file.seller_id)
    if seller is None or seller.keys_remaining <= 0:
        raise APIException(
            status_code=409,
            error_code=ErrorCode.SELLER_OUT_OF_CREDITS.value,
            message="This item is temporarily unavailable (seller out of key credits).",
        )
    amount_paise = int(Decimal(file.price) * 100)
    order_id = payment_service.create_order(amount_paise, f"rcpt_{secrets.token_hex(8)}")
    # Record the platform commission for this sale from the admin-editable
    # brackets, so it can be audited later. Fixed from the price at order time.
    commission_rate, commission_amount = commission_service.compute_commission(file.price)
    txn = Transaction(
        buyer_id=current_user.id,
        file_id=file.id,
        amount=file.price,
        commission_amount=commission_amount,
        commission_rate=commission_rate,
        status=TransactionStatus.created,
        razorpay_order_id=order_id,
    )
    db.add(txn)
    db.commit()
    return PurchaseResponse(razorpay_order_id=order_id, amount=float(file.price))
