Environment note: Docker and WSL2 are fully working (Step 1 and Step 2 both verified end-to-end in Docker: 17/17 then 27/27 tests passing via docker-compose exec). Do not fall back to a host-Postgres workaround under any circumstance — if your sandbox can't reach the Docker daemon, say so explicitly and stop; the user will run the Docker verification commands themselves in their own terminal.

Schema note: IMPLEMENTATION_PLAN.md §4's encrypted_files table now has a new column, encryption_passkey (added after Step 2 was built) — see §11.3. Since Alembic isn't introduced until §9 Step 7, add the column to models/encrypted_file.py and then run `docker-compose down -v` before `docker-compose up --build -d` so create_all rebuilds the schema cleanly on a fresh volume — the existing dev data from Step 2 does not need to be preserved. State this explicitly in your summary so the user knows their old dev Postgres volume was wiped.

Crypto tools note: tools/ at the project root now contains encrypt.c and decrypt.c (source only, from Tushar Aggarwal — see IMPLEMENTATION_PLAN.md §11.6). These were originally Windows-compiled; do NOT assume any pre-built .exe works inside the Linux Docker container. Add a gcc build step to the Dockerfile that compiles both fresh inside the container image (gcc -o tools/encrypt tools/encrypt.c and the same for decrypt — drop the .exe extension, Linux doesn't need it). services/crypto_service.py must call the Linux-compiled binaries at tools/encrypt and tools/decrypt, not tools/encrypt.exe or encryption-core/.

Implement Step 3 from IMPLEMENTATION_PLAN.md §9 only — nothing beyond it. Re-read §5, §6, and §11 in full before writing anything — §11 was rewritten since Step 2 with the real, as-built crypto tool contract (real CLI args, real exit codes, real encryption_passkey handling), replacing an earlier hypothetical version. Steps 1–2 are built and verified. Do not modify app/core/, app/routes/auth.py, app/routes/seller.py, tests/test_auth.py, tests/test_seller_files.py, or tests/test_key_generation.py unless a genuine bug is found — ask first.

Scope: the verify/confirm decrypt flow — the most important step in the whole system.
- models/decrypt_token.py (§4 decrypt_tokens table exactly)
- models/audit_log.py (§4 audit_logs table exactly, including attempted_key_string for logging lookups against garbage keys)
- Add encryption_passkey column to models/encrypted_file.py per §11.3 and §4's update
- services/key_service.py — extend with the full §5 verify sequence: row-locked transaction (SELECT ... FOR UPDATE), HWID bind-on-first-use, uses_remaining decrement, decrypt_tokens creation, audit_logs write — every branch (invalid_key, hwid_mismatch, exhausted, revoked, success) writes exactly one audit log entry, per §5's numbered steps
- services/crypto_service.py — wraps subprocess calls to the Linux-compiled tools/decrypt binary per §11.1, mapping exit codes to the shared error_code vocabulary in §11.4. For this step you only need decrypt's contract (verify/confirm doesn't call encrypt)
- routes/license.py — POST /license/verify and POST /license/confirm-decrypt, matching openapi.yaml's VerifyRequest/VerifyResponse/ConfirmDecryptRequest shapes exactly, including the exact JSON example payloads in §5
- tests/test_key_race_condition.py — THE most important test in this entire project. 20+ concurrent verify requests against a single 1-use key, against real Postgres (not SQLite — this test is meaningless against SQLite per §6), asserting exactly one succeeds. Do not consider this step done until this test is written AND passing.
- tests/test_license_verify.py — every branch from §5: wrong key, wrong hwid, exhausted, revoked, expired token, double-confirm on the same token.

Hard rules, do not improvise:
- Sync SQLAlchemy throughout, matching Steps 1–2's exact pattern.
- The row lock (SELECT ... FOR UPDATE) must wrap the entire check-and-decrement sequence in one transaction — re-read §5 steps 1-11 and §6 before implementing this, the ordering matters.
- A HWID mismatch does NOT decrement uses_remaining — only a genuine attempt with the bound device (or first-use binding) does.
- decrypt_tokens are single-use and short-TTL (30s per §4/§11) — confirm-decrypt must reject an already-consumed or expired token with 410, and this must not be bypassable by calling verify again for a fresh token on the same "attempt."
- decryption_key_material in the VerifyResponse is the file's encryption_passkey (§11.3) — not a derived value, since the current cipher doesn't use key derivation.
- ip_address is read from the request itself server-side, never trusted from the client body.

Where this spec already decided something, use it exactly as written. Where something isn't specified, stop and ask — do not silently pick a convention.

Definition of done (§9 Step 3): test_key_race_condition.py passes against real Postgres inside Docker with 20+ concurrent requests against a 1-use key, exactly one succeeding — run it and show actual output. Every branch of test_license_verify.py is green. Full suite (all steps combined) passes via docker-compose exec api pytest -v tests/ — run this yourself in Docker, don't claim it. If your sandbox can't reach Docker, stop and say so explicitly rather than falling back to a workaround.

Do not start Step 4 or anything from §13. Stop after Step 3 and summarize what you built, the schema change and its effect on existing dev data, and any open questions.