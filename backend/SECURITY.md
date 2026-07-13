# Security policy & threat model

SecureVault is, functionally, a security product — its entire value proposition is resisting piracy and producing trustworthy audit evidence. This document exists so all three of us are working from the same threat model instead of each assuming someone else covered a given attack.

**Status note:** as of Step 7 (Alembic migrations) plus the §13.4 admin-hardening pass, the items below marked ✅ are implemented and test-verified, not just planned.

## Reporting a vulnerability

If any of the three of us finds a security issue during development — in our own code or in a dependency — report it directly to Tushar (backend owner) before discussing it anywhere public, including group chats with people outside the project. Once the platform has real users, this section should be replaced with a proper disclosure process (a dedicated email, a defined response-time commitment) before launch.

## Threat model, by category

This uses STRIDE as a checklist, not because we need to be formal about it, but because it's a fast way to make sure nothing obvious got skipped.

### Spoofing
- **Fake or guessed license keys.** ✅ Mitigated — keys generated with `secrets` (cryptographically random), never sequential or predictable, collision-checked before insert.
- **Spoofed HWID.** A sufficiently motivated attacker can fake hardware identifiers on their own machine. HWID binding is a deterrent against casual sharing, not a cryptographic guarantee — this limitation should be stated honestly to sellers, not oversold as unbreakable.
- **Spoofed admin identity.** ✅ Addressed — TOTP is required for admin logins (§13.4 item 2, built), the role check reads from the DB user rather than trusting a JWT claim, and there is no code path from any public endpoint that can create or promote a user to admin (verified by test since Step 1).

### Tampering
- **Modified `.vault` files in transit.** Partially addressed — `encrypted_files.file_hash_sha256` is checked at upload time. The current crypto tools don't embed a header/hash inside the file itself (IMPLEMENTATION_PLAN.md §11.5), so this check is declared-at-upload rather than independently re-derivable from the file — a known, accepted v1 simplification.
- **Client-side tampering with the decryptor client** (a modified client that skips the verify call, or that reports `confirm-decrypt` without a real decrypt happening). Out of scope for v1 — the server-side checks (`uses_remaining`, HWID) are the real enforcement layer; the client is a convenience, not a trust boundary.

### Repudiation
- ✅ This is the entire point of the `audit_logs` table, and — as of the admin-hardening pass — the `admin_action_logs` table too. A buyer or seller claiming "that never happened" is checkable against an immutable, timestamped record; so is an admin's own login and every dispute-lookup they perform (including 404s). The admin panel's own actions are now equally unforgeable, closing the original gap this section flagged.

### Information disclosure
- **Database breach exposing decryption key material.** ⚠️ **Known, accepted gap, not the originally planned design.** The original plan (§11.3, earlier draft) called for storing only a derivation seed combined with the buyer's HWID via Argon2id, so a DB breach alone wouldn't be enough to decrypt anything. **As actually built, the current XOR cipher has no derivation step** — `encrypted_files.encryption_passkey` is the literal key material, released as-is on a successful verify. A DB breach *does* expose usable decryption keys directly. This is downstream of the crypto core being a teaching-grade XOR cipher rather than a KDF-compatible cipher (§11.2) — revisit together if/when the cipher itself is upgraded.
- **Leaking who bought what.** Access control enforced at the query level (buyer's purchase history readable only by that buyer and admins).

### Denial of service
- **Login brute-forcing.** ✅ Rate-limited: 5/15min/IP for buyer/seller, 3/15min/IP for admin accounts specifically, in separate buckets so the two limits can't interfere (§13.4 item 6, built).
- **Verify-endpoint flooding.** The row-locking transaction in §5/§6 prevents the *financial* exploit (over-issuing decrypts), but a flood of verify requests is still a resource-exhaustion vector worth rate-limiting per key or per IP once the platform has real traffic — not required for v1, flagged as a known gap.
- **✅ NEW — the payment TOCTOU gap (Steps 5–6).** There's a time-of-check-to-time-of-use gap between checking a seller's remaining key-credits at order-creation time and the actual decrement at webhook-capture time. Two near-simultaneous genuine (paid) purchases against a seller with exactly 1 credit remaining could both succeed, over-issuing one key beyond what the seller's credit balance should allow.
  - **Why this is accepted as low-priority, not a Step-3-style emergency:** exploiting it requires two real, successfully-paid transactions (not a free, scriptable attack); the blast radius is the *seller* involuntarily giving away one extra key — a revenue-loss problem for them, not a security or data-integrity breach for the platform or buyers.
  - **Deliberately deferred.** Revisit via an order-time credit "reservation" (decrement optimistically at order creation, release on payment failure/timeout) once real traffic makes this a live concern — not before.

### Elevation of privilege
- ✅ Covered and built: TOTP for admins, no public code path to the `admin` role (test-verified), shorter admin session lifetime with no silent refresh, and an app-level IP allowlist for `/admin/*`.
- **Still needed, not yet done:** infra-level gating (reverse proxy / Cloudflare Access / VPN) in front of `/admin/*` in production — the app-level IP allowlist alone isn't sufficient once a real proxy sits in front of the app (the app only sees the proxy's IP at that point). This is a deployment-time task, not a code task, and is squarely on whoever handles deployment.

## Secrets handling

- `.env` files are never committed — confirm `.gitignore` excludes them before the first commit, not after.
- `SECRET_KEY` and `JWT_SECRET_KEY` must be distinct values, generated via `openssl rand -hex 32` or equivalent, never reused across dev/staging/prod.
- **`totp_secret` (new, admin-hardening pass):** generated exclusively by `scripts/seed_dev_data.py` via `pyotp.random_base32()` — no route ever creates or resets one. Treat this the same as a password hash: never log it, never expose it via any API response.
- Razorpay keys, DB credentials, and any future S3/R2 credentials follow the same rule — one set per environment, none shared, none hardcoded anywhere in the codebase even temporarily "just for testing."

## Dependency hygiene

Pin dependency versions in `requirements.txt` and `Cargo.toml` rather than using open ranges, and periodically check both against known CVE databases (`pip-audit` for Python, `cargo audit` for Rust) — cheap to run, easy to forget, worth putting on a recurring reminder once the project is live rather than assuming it'll get done ad hoc.