"""Seller request/response schemas — shapes match ``openapi.yaml`` exactly.

POST /seller/files body: {title, price, storage_key, declared_hash} (all
required). Response is the FileListing shape. ``default_uses_per_key`` is not
part of the request in the openapi contract, so it takes the model default (3).
"""

from __future__ import annotations

from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict


class FileCreateRequest(BaseModel):
    title: str
    price: float
    storage_key: str
    declared_hash: str


class FileListingResponse(BaseModel):
    """Matches openapi.yaml components.schemas.FileListing."""

    model_config = ConfigDict(from_attributes=True)

    id: UUID
    title: str
    price: float
    default_uses_per_key: int
    seller_id: UUID
    is_active: bool
    created_at: datetime




class BuyPackRequest(BaseModel):
    pack_id: str


class KeyPackOption(BaseModel):
    """A purchasable key-pack tier (GET /seller/key-packs)."""

    id: str
    label: str
    credits: int
    price: float


class BuyPackResponse(BaseModel):
    razorpay_order_id: str
    amount: float
    credits: int
    pack_id: str



class UploadUrlResponse(BaseModel):
    """Matches openapi.yaml /seller/upload-url 200 shape."""

    upload_url: str
    storage_key: str


class KeysRemainingResponse(BaseModel):
    """Matches openapi.yaml /seller/keys-remaining 200 shape."""

    keys_remaining: int