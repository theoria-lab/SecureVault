"""Custom exceptions + handlers producing the shared error envelope.

Every error response uses the ``{"error_code", "message"}`` shape from
IMPLEMENTATION_PLAN.md §5 example payloads and §13.3, matching
``openapi.yaml``'s ``ErrorResponse``.
"""

from __future__ import annotations

import enum

from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException


class ErrorCode(str, enum.Enum):
    """Shared error_code vocabulary (mirrors openapi.yaml ErrorResponse.enum)."""

    INVALID_KEY = "INVALID_KEY"
    HWID_MISMATCH = "HWID_MISMATCH"
    USES_EXHAUSTED = "USES_EXHAUSTED"
    KEY_REVOKED = "KEY_REVOKED"
    TOKEN_EXPIRED = "TOKEN_EXPIRED"
    FILE_IO_ERROR = "FILE_IO_ERROR"
    DECRYPTION_FAILED = "DECRYPTION_FAILED"
    UNAUTHORIZED = "UNAUTHORIZED"
    VALIDATION_ERROR = "VALIDATION_ERROR"
    RATE_LIMITED = "RATE_LIMITED"
    SELLER_OUT_OF_CREDITS = "SELLER_OUT_OF_CREDITS"


class APIException(Exception):
    """Raised inside routes/deps to return a typed error envelope."""

    def __init__(self, status_code: int, error_code: str, message: str) -> None:
        self.status_code = status_code
        self.error_code = error_code
        self.message = message
        super().__init__(message)


def _envelope(status_code: int, error_code: str, message: str) -> JSONResponse:
    return JSONResponse(
        status_code=status_code,
        content={"error_code": error_code, "message": message},
    )


async def api_exception_handler(request: Request, exc: APIException) -> JSONResponse:
    return _envelope(exc.status_code, exc.error_code, exc.message)


async def validation_exception_handler(
    request: Request, exc: RequestValidationError
) -> JSONResponse:
    # openapi documents register validation errors as 400 + ErrorResponse.
    return _envelope(
        status.HTTP_400_BAD_REQUEST,
        "VALIDATION_ERROR",
        "Request validation failed.",
    )


async def http_exception_handler(
    request: Request, exc: StarletteHTTPException
) -> JSONResponse:
    error_code = "UNAUTHORIZED" if exc.status_code == status.HTTP_401_UNAUTHORIZED else "ERROR"
    message = exc.detail if isinstance(exc.detail, str) else "Error"
    return _envelope(exc.status_code, error_code, message)


def register_exception_handlers(app: FastAPI) -> None:
    app.add_exception_handler(APIException, api_exception_handler)
    app.add_exception_handler(RequestValidationError, validation_exception_handler)
    app.add_exception_handler(StarletteHTTPException, http_exception_handler)
