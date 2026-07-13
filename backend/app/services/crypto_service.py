"""Wrapper around the compiled C decrypt tool (§11.1). Decrypt only for Step 3.

NOT invoked by the verify/confirm routes — per §2/§11.1 the API server never
touches ciphertext; the buyer's client runs ``decrypt`` with the
``decryption_key_material`` returned by /license/verify. This exists as the
tested integration point (mocked ``subprocess`` per §11.6).

CLI contract (§11.1):  ``decrypt <encrypted_file> <output_file> <passkey>``
  exit 0   -> success, stdout ``OK:<byte_count>``
  exit 3-6 -> file I/O failures  -> FILE_IO_ERROR    (§11.4)
  any other non-zero             -> DECRYPTION_FAILED (§11.4)
"""

from __future__ import annotations

import subprocess
from dataclasses import dataclass
from pathlib import Path

# Repo-root/tools/decrypt — the Linux binary compiled in the Docker image (§11.6).
_REPO_ROOT = Path(__file__).resolve().parents[2]
DECRYPT_BINARY = _REPO_ROOT / "tools" / "decrypt"

_FILE_IO_EXIT_CODES = {3, 4, 5, 6}  # §11.4


@dataclass
class DecryptResult:
    ok: bool
    byte_count: int | None = None
    error_code: str | None = None
    exit_code: int | None = None


def decrypt_file(
    encrypted_file: str | Path,
    output_file: str | Path,
    passkey: str,
    binary: str | Path | None = None,
) -> DecryptResult:
    """Run the decrypt binary and map its exit code to an error_code (§11.4)."""
    binary_path = str(binary or DECRYPT_BINARY)
    proc = subprocess.run(
        [binary_path, str(encrypted_file), str(output_file), passkey],
        capture_output=True,
        text=True,
    )

    if proc.returncode == 0:
        stdout = (proc.stdout or "").strip()
        byte_count = None
        if stdout.startswith("OK:"):
            try:
                byte_count = int(stdout[3:])
            except ValueError:
                byte_count = None
        return DecryptResult(ok=True, byte_count=byte_count, exit_code=0)

    error_code = (
        "FILE_IO_ERROR"
        if proc.returncode in _FILE_IO_EXIT_CODES
        else "DECRYPTION_FAILED"
    )
    return DecryptResult(ok=False, error_code=error_code, exit_code=proc.returncode)
