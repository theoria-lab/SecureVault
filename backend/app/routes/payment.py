"""Razorpay webhook (§9 Step 5). Public — authenticated by HMAC signature.

This is the ONLY async route in the app: it must read the RAW request body
(bytes) to verify the HMAC signature BEFORE any parsing, and Starlette exposes
the body only via ``await request.body()``. The synchronous DB work is offloaded
with ``run_in_threadpool`` so the event loop is never blocked by sync SQLAlchemy
(honouring the all-sync-DB rule in §2).
"""

from __future__ import annotations

import json

from fastapi import APIRouter, Request
from fastapi.concurrency import run_in_threadpool

from app.exceptions import APIException
from app.services import payment_service

router = APIRouter(prefix="/payment", tags=["payment"])


@router.post("/webhook")
async def razorpay_webhook(request: Request) -> dict:
    raw_body = await request.body()  # RAW bytes FIRST, before any parsing
    signature = request.headers.get("X-Razorpay-Signature")
    if not payment_service.verify_webhook_signature(raw_body, signature):
        # Reject with zero DB writes.
        raise APIException(
            status_code=400,
            error_code="VALIDATION_ERROR",
            message="Invalid or missing webhook signature.",
        )

    try:
        payload = json.loads(raw_body or b"{}")
    except (ValueError, TypeError) as exc:
        raise APIException(
            status_code=400,
            error_code="VALIDATION_ERROR",
            message="Malformed webhook body.",
        ) from exc

    if not isinstance(payload, dict) or payload.get("event") != "payment.captured":
        return {"status": "ignored"}  # unknown/irrelevant event -> 200 no-op

    return await run_in_threadpool(payment_service.handle_payment_captured, payload)
