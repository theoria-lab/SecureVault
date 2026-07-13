"""Unit tests for crypto_service exit-code -> error_code mapping (§11.4), mocked."""

from __future__ import annotations

from unittest.mock import MagicMock, patch

import pytest

from app.services import crypto_service


def _proc(returncode, stdout=""):
    m = MagicMock()
    m.returncode = returncode
    m.stdout = stdout
    m.stderr = ""
    return m


def test_decrypt_success_parses_byte_count():
    with patch(
        "app.services.crypto_service.subprocess.run",
        return_value=_proc(0, "OK:184320"),
    ):
        r = crypto_service.decrypt_file("in.vault", "out.bin", "passkey")
    assert r.ok is True
    assert r.byte_count == 184320
    assert r.error_code is None


@pytest.mark.parametrize(
    "code,expected",
    [
        (3, "FILE_IO_ERROR"),
        (4, "FILE_IO_ERROR"),
        (5, "FILE_IO_ERROR"),
        (6, "FILE_IO_ERROR"),
        (1, "DECRYPTION_FAILED"),
        (2, "DECRYPTION_FAILED"),
        (7, "DECRYPTION_FAILED"),
    ],
)
def test_decrypt_exit_code_mapping(code, expected):
    with patch(
        "app.services.crypto_service.subprocess.run", return_value=_proc(code, "")
    ):
        r = crypto_service.decrypt_file("in.vault", "out.bin", "passkey")
    assert r.ok is False
    assert r.error_code == expected
    assert r.exit_code == code
