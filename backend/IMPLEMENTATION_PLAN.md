# SecureVault — Backend Implementation Plan
### FastAPI + PostgreSQL (sync SQLAlchemy) — Full Build Brief

This document is a complete specification, not code. Hand it to Claude Opus 4.8 (or any engineer) as the brief to implement from. It covers every module, every table, every endpoint, every edge case, and the order to build them in. Nothing here should need re-deriving from scratch — it should only need typing out.

### Context — who's building what

- **Tushar (me)** — backend and all database work. Comfortable in Python, Rust, C, Java, JS, HTML, CSS. This document is my spec, and I'm the one implementing it.
- **Dev** — frontend. UI/UX, HTML, JS, CSS, React. Builds the Next.js web app described in §13, consuming the API this document specifies. He does not need to read §4–§11 in depth — point him at §13 once it exists.
- **Tushar Aggarwal** — cybersecurity. Owns the encryption/decryption core (Rust/C) described in §11. His tools are nearly finished as of this writing; the CLI/format contract in §11 is what keeps his work and mine decoupled enough to integrate without surprises.

**Instruction to whoever implements this (Opus 4.8 or otherwise): implement exactly as specified. Where a decision is explicitly left open in this document (see §10, "things that will bite you later"), stop and ask rather than silently picking one. Where something isn't covered at all, flag the gap rather than inventing a convention that isn't written down here.** This is a security-sensitive system where quiet, well-intentioned improvisation is more dangerous than an incomplete spec — an incomplete spec gets noticed and fixed; a silent wrong assumption gets shipped.

---

## 1. What this system actually is

A licensing and piracy-proofing layer for digital files. Sellers encrypt a file once; the encrypted blob can be shared anywhere for free. Only someone holding a valid, unused license key — and running the approved decryptor client on a bound device — can ever produce readable output. The backend's job is: identity, money, keys, and an unforgeable log of who did what, when, from where, and on what device.

Three things must always be true, and every design decision below serves one of them:
1. **The original file never touches the server.** Only the encrypted blob and its metadata do.
2. **A license key's state (uses remaining, device binding) is the single source of truth**, and it lives only in Postgres — never trusted from the client.
3. **Every verification attempt is logged, immutably, before the response is sent** — because the audit log is the product's actual value proposition (dispute resolution), not a nice-to-have.

---

## 2. Non-negotiable architectural rules

- **Sync SQLAlchemy, not async.** You chose sync for simplicity — stick with it. Do not mix `asyncio` routes with sync DB calls; every route in this API is a normal `def`, not `async def`, unless it's calling an external HTTP API (Razorpay) where you want non-blocking I/O. Mixing sync DB + async routes is the single most common FastAPI foot-gun; avoid it entirely by staying sync end-to-end for v1.
- **The API never sees the file's original bytes.** Encryption happens client-side (browser WASM build of the Rust core, or the seller's local CLI) or in a short-lived, throwaway container that discards the plaintext immediately after — never persisted, never logged, never in a temp directory that survives the request.
- **All state-changing key operations happen inside a single DB transaction with row-level locking** (`SELECT ... FOR UPDATE`) on the `license_keys` row. Two simultaneous verify requests for the same key must not both succeed in decrementing `uses_remaining` past zero. This is the classic race condition this whole business model lives or dies on — a pirate scripting 50 parallel requests against a key with 1 use remaining must not get 50 successful decrypts.
- **Every write to `audit_logs` happens in the same transaction as the state change it's logging**, never as an afterthought. If the transaction rolls back, the log entry rolls back with it — but the log entry for a *failed* verify (wrong HWID, expired, exhausted) must still commit even though nothing else changed. Treat "log the failure" as itself a state change.
- **Decrypt tokens are single-use, short-TTL, and stored server-side** (Redis if you add it later, or a `decrypt_tokens` table with sync Postgres for v1 — see §5). Never a JWT that the client can replay, because replay is exactly the attack this system exists to prevent.
- **Passwords: bcrypt via `passlib`, cost factor 12+.** License keys and decrypt tokens: `secrets.token_urlsafe`, never `random` or `uuid4` alone for anything security-relevant (uuid4 is fine for primary keys, not for secrets).

---

## 3. Full directory structure

```
securevault-backend/
├── app/
│   ├── main.py                     # FastAPI app, router registration, startup
│   ├── core/
│   │   ├── config.py                # Settings (pydantic-settings, .env driven)
│   │   ├── database.py              # engine, SessionLocal, get_db dependency
│   │   ├── security.py              # password hashing, JWT encode/decode
│   │   └── deps.py                  # get_current_user, get_current_seller, get_current_admin
│   ├── models/                      # SQLAlchemy ORM classes, one file per table
│   │   ├── user.py
│   │   ├── encrypted_file.py
│   │   ├── license_key.py
│   │   ├── audit_log.py
│   │   ├── transaction.py
│   │   └── decrypt_token.py
│   ├── schemas/                     # Pydantic request/response models, one file per domain
│   │   ├── auth.py
│   │   ├── seller.py
│   │   ├── buyer.py
│   │   ├── license.py
│   │   └── admin.py
│   ├── routes/                      # One router per domain, thin — delegate to services/
│   │   ├── auth.py                  # register, login, refresh, logout
│   │   ├── seller.py                # upload metadata, list files, buy key-packs
│   │   ├── buyer.py                 # browse marketplace, purchase, list owned keys
│   │   ├── license.py               # POST /verify, POST /confirm-decrypt  ← the core
│   │   ├── admin.py                 # dispute lookup, user mgmt, platform stats
│   │   └── payment.py                # Razorpay order creation + webhook
│   ├── services/                    # All business logic lives here, not in routes
│   │   ├── auth_service.py
│   │   ├── key_service.py           # generation, validation, HWID binding, decrement logic
│   │   ├── audit_service.py         # centralized "write a log entry" — routes never write logs directly
│   │   ├── payment_service.py       # Razorpay order + signature verification
│   │   └── fraud_service.py         # Step 8 threshold + Step 8b ML model — detection only
│   ├── ml/                          # (Step 8b) Fraud ML — feature extraction, model-agnostic of routes
│   │   └── feature_extraction.py
│   └── exceptions.py                 # Custom exception classes + FastAPI exception handlers
├── alembic/                          # DB migrations — never use create_all() past week 1
│   ├── env.py
│   └── versions/
├── tests/
│   ├── test_auth.py
│   ├── test_license_verify.py        # This file matters more than any other — see §8
│   ├── test_key_race_condition.py    # Concurrency test — see §6
│   ├── test_fraud_service.py          # Step 8 threshold tests
│   ├── test_fraud_ml.py               # Step 8b model + fallback tests
│   └── conftest.py                   # Test DB fixture, isolated per test
├── scripts/
│   ├── seed_dev_data.py              # Creates a test seller, buyer, file, key for local dev
│   └── train_fraud_model.py          # (Step 8b) manual/offline IsolationForest trainer
├── .env.example
├── requirements.txt
├── alembic.ini
├── Dockerfile
└── docker-compose.yml                 # api + postgres, one command to run locally
```

**Why services/ is separate from routes/:** routes should only parse the request, call one service function, and shape the response. All the "what actually happens" logic — locking rows, checking HWID, writing audit entries — lives in services so it's independently testable without spinning up HTTP.

---

## 4. Database schema — every table, every column, every reason

### `users`
| Column | Type | Notes |
|---|---|---|
| id | UUID, PK | `default=uuid4` |
| email | VARCHAR, unique, indexed | |
| password_hash | VARCHAR | bcrypt |
| role | ENUM(buyer, seller, admin) | a user can be both buyer and seller in practice — consider a separate `is_seller` boolean instead of forcing one role; simpler to allow both |
| keys_remaining | INT, default 0 | seller's purchased key-credit balance |
| is_active | BOOLEAN, default true | for soft-banning abusive accounts without deleting history |
| totp_secret | VARCHAR(64), nullable | ✅ Built (admin-hardening pass). Base32 TOTP secret for admin 2FA (§13.4). NULL for non-admins and for an admin until seeded; an admin with no secret cannot log in at all. Generated exclusively by `scripts/seed_dev_data.py` via `pyotp.random_base32()` — no route ever creates or resets one. |
| created_at | TIMESTAMP | |

### `encrypted_files`
| Column | Type | Notes |
|---|---|---|
| id | UUID, PK | |
| seller_id | UUID, FK → users | |
| title | VARCHAR | seller-facing display name, not the real filename |
| storage_key | VARCHAR | path in S3/R2 to the encrypted blob |
| file_hash_sha256 | VARCHAR | hash of the **encrypted** blob, for integrity checks on download |
| encryption_passkey | VARCHAR | the raw XOR passkey used by the current crypto core (§11.3) — generated server-side via `secrets.token_urlsafe(32)`, released to a verified buyer only as `decryption_key_material` in the `/license/verify` response, never exposed elsewhere |
| price | DECIMAL(10,2) | |
| default_uses_per_key | SMALLINT, default 3 | seller can override per-listing |
| is_active | BOOLEAN, default true | seller can delist without deleting purchase history |
| created_at | TIMESTAMP | |

### `license_keys`
| Column | Type | Notes |
|---|---|---|
| id | UUID, PK | |
| key_string | VARCHAR(48), unique, indexed | format: `SV-XXXX-XXXX-XXXX-XXXX`, generated via `secrets`, never sequential |
| file_id | UUID, FK → encrypted_files | |
| buyer_id | UUID, FK → users | |
| hwid_hash | VARCHAR, nullable | SHA-256 of the device fingerprint; NULL until first successful verify, then locked |
| uses_remaining | SMALLINT | decremented atomically, never goes below 0 |
| status | ENUM(active, exhausted, revoked) | `revoked` = admin killed it manually (refund, abuse) |
| issued_at | TIMESTAMP | |
| last_used_at | TIMESTAMP, nullable | |

**Index note:** `key_string` must be indexed and looked up in O(1) — this is the hottest read path in the whole system.

### `decrypt_tokens`
| Column | Type | Notes |
|---|---|---|
| id | UUID, PK | this value IS the token the client receives |
| license_key_id | UUID, FK → license_keys | |
| expires_at | TIMESTAMP | issued_at + 30s |
| consumed | BOOLEAN, default false | flipped true the instant `/confirm-decrypt` is called — makes replay impossible |

This table exists so tokens survive a server restart and so you don't need Redis for v1. Add a cron/scheduled cleanup (or just filter `expires_at > now()` on lookup and vacuum old rows weekly) — don't let it grow unbounded.

### `audit_logs` (append-only — no UPDATE or DELETE permission at the DB role level if you want to be serious about this)
| Column | Type | Notes |
|---|---|---|
| id | BIGSERIAL, PK | |
| license_key_id | UUID, FK, nullable | nullable because a lookup with a garbage key string still gets logged |
| attempted_key_string | VARCHAR, nullable | log what was typed even if it doesn't match anything — catches brute-force attempts |
| ip_address | INET | |
| hwid_hash | VARCHAR, nullable | |
| action | ENUM(verify_attempt, decrypt_confirmed) | |
| result | ENUM(success, invalid_key, hwid_mismatch, exhausted, expired, revoked) | |
| created_at | TIMESTAMP | |

### `transactions`
| Column | Type | Notes |
|---|---|---|
| id | UUID, PK | |
| buyer_id | UUID, FK → users | |
| file_id | UUID, FK → encrypted_files, nullable | null for seller key-pack purchases |
| license_key_id | UUID, FK, nullable | set once the key is generated |
| razorpay_order_id | VARCHAR | |
| razorpay_payment_id | VARCHAR, nullable | set on webhook confirmation |
| amount | DECIMAL(10,2) | |
| status | ENUM(created, paid, failed, refunded) | |
| created_at | TIMESTAMP | |

### `admin_action_logs` — ✅ Built (admin-hardening pass, §13.4 item 5)
| Column | Type | Notes |
|---|---|---|
| id | BIGSERIAL, PK | |
| admin_user_id | UUID, FK → users, `ON DELETE SET NULL`, nullable | preserves the log if the admin account is later deleted, matching `audit_logs` philosophy |
| action | VARCHAR | e.g. `"admin_login"`, `"dispute_lookup"` — plain string, not an enum, so future admin actions (revoke, ban) don't require a migration to add a value |
| target | VARCHAR, nullable | e.g. the `key_string` looked up; null for actions with no single target (like login) |
| ip_address | INET | |
| created_at | TIMESTAMP | |

Append-only, same spirit as `audit_logs` — this is what makes the admin's *own* actions as unforgeable as the buyer/seller trail. Written by a shared `record_admin_action()` helper on every successful admin login and every `/admin/disputes/{key_string}` call (including ones that 404).

**Relationships to double check before building:** `license_keys.buyer_id` → `users`, `license_keys.file_id` → `encrypted_files`, `encrypted_files.seller_id` → `users`, `audit_logs.license_key_id` → `license_keys`, `transactions.license_key_id` → `license_keys`. Get the cascade behavior right: never `ON DELETE CASCADE` on `audit_logs` — if a key or user is deleted, the audit trail must survive (set FK to nullable + `ON DELETE SET NULL`).

---

## 5. The core flow, specified precisely (this is the part that must have zero bugs)

### `POST /license/verify`
**Request body:** `key_string`, `file_id`, `hwid_hash`, `ip_address` (take real IP from request, don't trust a client-supplied field for this one).

**Server-side sequence, all inside one DB transaction:**
1. `SELECT * FROM license_keys WHERE key_string = ? FOR UPDATE` — row lock, so no concurrent request can read a stale `uses_remaining`.
2. If no row found → write `audit_logs` entry with `result=invalid_key`, commit, return 404. Do this even though there's "nothing to lock" — log the attempt anyway using the raw string.
3. If `status != active` → log `result` matching the actual status (`exhausted` or `revoked`), commit, return 403.
4. If `hwid_hash` column is NULL (first use) → set it to the incoming hwid_hash, this binds the key to this device permanently.
5. Else if `hwid_hash` column != incoming hwid_hash → log `result=hwid_mismatch`, commit, return 403. **Do not decrement uses_remaining on a mismatch** — a mismatch isn't a legitimate use attempt, it's someone else's device.
6. If `uses_remaining <= 0` → log `result=exhausted`, commit, return 403 (this should be unreachable if status is kept in sync, but check it anyway — defense in depth).
7. All checks passed: decrement `uses_remaining` by 1, update `last_used_at`, and if `uses_remaining` hits 0 set `status=exhausted`.
8. Create a `decrypt_tokens` row: new UUID, `expires_at = now() + 30s`, `consumed=false`.
9. Write `audit_logs` entry with `result=success`.
10. Commit the transaction.
11. Return the `decrypt_tokens.id` to the client as `decrypt_token`.

**§5 also enforces (added during Step 3's file_id-mismatch follow-up fix): the request's `file_id` must match the found key's `file_id`, checked immediately after step 2 and before step 3. A mismatch returns the identical 404 `INVALID_KEY` response as "key not found" — a valid `key_string` with the wrong `file_id` must be indistinguishable from a bogus key, so a caller can't use valid keys to enumerate which `file_id`s exist.**

Note step 7 happens **before** confirmation of successful decryption — this is intentional. A "use" is consumed the moment the server hands out a valid token, not when the client says decryption worked. This closes the loophole where a client fetches a token, decrypts successfully offline, then deliberately never calls confirm to avoid "spending" the use.

### `POST /license/confirm-decrypt`
**Request body:** `decrypt_token`.

1. Look up token by id. If missing, already consumed, or `expires_at < now()` → return 410 Gone, log nothing new (the verify step already logged the attempt that created this token).
2. Set `consumed = true`.
3. Update the matching `audit_logs` row (the one from step 9 above) — or write a new `action=decrypt_confirmed` row linked to the same `license_key_id`. Prefer a new row: append-only means you never mutate a log entry once written, even to add "and then it succeeded."
4. Commit. Return 200.

This second call is optional from a security standpoint (the file's already decrypted client-side by the time this fires) but critical for the dispute-resolution story — it's what proves in the admin panel "yes, the file was successfully opened at 10:02am," not just "a token was issued."

### Example payloads (exact shape — don't improvise field names or nesting)

`POST /license/verify` — request:
```json
{
  "key_string": "SV-7F2A-9K1D-3M8Q-XZ01",
  "file_id": "b3f1c2d4-5678-4abc-9def-1234567890ab",
  "hwid_hash": "a94a8fe5ccb19ba61c4c0873d391e987982fbbd3"
}
```
(`ip_address` is deliberately absent from the body — the server reads it from the request itself, per §5's rule about not trusting a client-supplied IP.)

`POST /license/verify` — success response (`200`):
```json
{
  "decrypt_token": "9e1071c4-3b2a-4f5e-8d6c-7a8b9c0d1e2f",
  "decryption_key_material": "base64-encoded-derivation-seed==",
  "expires_at": "2026-07-03T10:15:32Z",
  "uses_remaining": 2
}
```
(`decryption_key_material` per §11.3 — this is the file's `encryption_passkey` as-built, not a KDF-derived value, since the current cipher doesn't do key derivation.)

`POST /license/verify` — failure response (`403`), same envelope shape regardless of which check failed, so the client only needs one parser:
```json
{
  "error_code": "HWID_MISMATCH",
  "message": "This key is already bound to a different device."
}
```
(`error_code` values come from the shared enum in §11.4 — this is the one place backend errors and crypto-core errors must agree on vocabulary.)

`POST /license/confirm-decrypt` — request:
```json
{
  "decrypt_token": "9e1071c4-3b2a-4f5e-8d6c-7a8b9c0d1e2f"
}
```
— response (`200`): `{"status": "confirmed"}`. Gone/expired/unknown token → `410` with the same `error_code`/`message` envelope, `error_code: "TOKEN_EXPIRED"`.

---

## 6. The race condition you must explicitly test for

Scenario: a key has `uses_remaining = 1`. Someone scripts 20 simultaneous `POST /license/verify` calls with the same key and hwid.

Without row locking, this is the classic read-then-write race: 20 requests all read `uses_remaining = 1`, all see it as valid, all decrement to 0, and 20 tokens get issued from one paid use.

`SELECT ... FOR UPDATE` inside the transaction (step 1 above) is what prevents this — it serializes the 20 requests, and requests 2 through 20 will all see `uses_remaining = 0` / `status = exhausted` by the time they get the lock.

**✅ Built and verified (Step 3):** `test_key_race_condition.py` fires 20 concurrent requests against a 1-use key, against real Postgres inside Docker, and asserts exactly one succeeds. This is the single highest-value test in the whole codebase — it protects the revenue model directly.

---

## 7. Auth design

- **JWT access token, 30 min expiry for buyer/seller** (`ACCESS_TOKEN_EXPIRE_MINUTES`), contains `user_id` and `role` in the payload, signed with `JWT_SECRET_KEY` (separate from the app's general `SECRET_KEY`).
- **Admin access tokens get a shorter, separately-configured TTL — `ADMIN_ACCESS_TOKEN_EXPIRE_MINUTES` (15 min as built).** See §13.4 for the full admin session model, which is now implemented, not just planned.
- **Refresh token, 7 day expiry**, stored as an httpOnly cookie, not localStorage (XSS mitigation) — buyer/seller only. **Admin logins receive NO refresh cookie at all (as built)** — forces a full password+TOTP re-login instead of a silent background refresh. `/auth/refresh` explicitly rejects a request whose underlying user is admin-role, as a defense-in-depth backstop even though no refresh cookie is ever issued to an admin in the first place.
- `get_current_user` dependency decodes the access token, loads the user from DB, checks `is_active`. `get_current_admin` (✅ built, `app/core/deps.py`) wraps it with a role check read from the DB user (not the token's role claim, so a forged claim can't escalate), raising 403 for an authenticated non-admin (401 for no/invalid token, from `get_current_user`).
- **Rate-limit `/auth/login`: 5 attempts per IP per 15 min for buyer/seller (as originally specified), 3 attempts per IP per 15 min for admin-role accounts specifically (✅ built, §13.4 item 6), in a separate rate-limit bucket** (`admin-login:{ip}` vs `login:{ip}`) so the two limits can't interfere with each other.
- **TOTP for admin logins (✅ built, §13.4 item 2).** `POST /auth/login` accepts an optional `totp_code`. If the account being logged into is admin-role, a valid TOTP code (via `pyotp`, `valid_window=1`) is required after the password check — an admin with no `totp_secret` configured cannot log in at all, full stop. Every admin-login failure (wrong password, wrong/missing TOTP, whatever) returns the identical generic 401 message so the failing factor is never observable to the caller.
- **IP allowlist for `/admin/*` (✅ built, §13.4 item 4).** `ADMIN_IP_ALLOWLIST` env var (comma-separated IPs/CIDRs, parsed via `ipaddress.ip_network(strict=False)`); empty/unset = disabled. Checks the real TCP peer (`request.client.host`), not the spoofable `X-Forwarded-For` header. This is explicitly an app-level defense-in-depth layer, **not** a substitute for infra-level gating (reverse proxy / Cloudflare Access / VPN) — behind a real proxy in production, the app only sees the proxy's IP, so the infra-level gate is still required for this to mean anything in production.

---

## 8. Testing priorities, in order of what actually matters

1. **`test_key_race_condition.py`** — ✅ built, passing. Concurrent verify calls against a single-use key. This is the test that protects your revenue model.
2. **`test_license_verify.py`** — ✅ built, passing. Every branch in the §5 sequence, including the file_id-mismatch fix.
3. **`test_auth.py`** — ✅ built, passing.
4. **`test_admin_hardening.py`** — ✅ built, passing. TOTP branches, admin token TTL, no-refresh-cookie behavior, admin-specific rate limiting, admin action logging, IP allowlist no-op-when-unset.
5. Payment webhook signature verification and the buyer purchase → key-issuance journey (Steps 5–6) — ✅ built, passing; see §9 for the one known accepted limitation (the TOCTOU credit-check gap, also noted in §10).
6. **`test_fraud_service.py`** (Step 8) and **`test_fraud_ml.py`** (Step 8b) — ✅ built, passing. Detection-only, non-blocking contract, plus model/fallback behavior.

---

## 9. Build order — status as of this writing

**Step 1 — Skeleton & auth.** ✅ **Done and verified in Docker** (17/17 tests). Register/login/refresh, JWT, rate limiting, `docker-compose up` with zero manual DB steps.

**Step 2 — Files & keys, no verification yet.** ✅ **Done and verified in Docker** (27/27 tests). Seller file metadata, license key generation via `secrets`, seed script.

**Step 3 — The verify/confirm flow + race-condition test.** ✅ **Done and verified in Docker** (46/46 tests, including a follow-up fix enforcing the `file_id`/key match — see §5). This is the highest-stakes step in the whole system and its test suite is the one most worth re-running after any future change nearby.

**Step 4 — Audit logging + admin dispute lookup.** ✅ **Done and verified in Docker** (52/52 tests). `GET /admin/disputes/{key_string}` behind `get_current_admin`; a key_string that only ever appears as a failed attempt (never a real key) returns 404, but a real key's trail correctly includes its own file_id-mismatch attempts (logged via `attempted_key_string` with `license_key_id=NULL`).

**Step 4b — §13.4 admin-hardening pass (not in the original numbered sequence — inserted between Steps 4 and 5).** ✅ **Done and verified in Docker** (65/65 tests). All five deferred §13.4 items: TOTP, shorter admin sessions with no silent refresh, stricter admin-specific rate limiting, an app-level IP allowlist, and the `admin_action_logs` table. Full detail in §4, §7, and §13.4 above/below — those sections now describe the as-built system, not just the plan.

**Step 5 — Payments.** ✅ **Done and verified in Docker.** Razorpay order creation, webhook signature verification (an unsigned/tampered webhook is provably rejected before any key is minted), webhook-triggered key generation.

**Step 6 — Buyer-facing routes.** ✅ **Done and verified in Docker** (87/87 tests as of Step 6/7). Full marketplace → purchase → webhook → "my keys" journey works end-to-end through the API.

**⚠️ Known accepted limitation from Steps 5–6 — see §10 for full detail:** there's a TOCTOU gap between the seller-credit-availability check at order-creation time and the actual credit decrement at webhook-capture time. Two near-simultaneous genuine purchases against a seller with exactly 1 credit remaining could both succeed, over-issuing one key beyond what the seller paid to have generated. This is **not** the same severity as the Step 3 race condition (that one was a free, scriptable attack against your revenue directly; this one requires two real, paid transactions and the worst case is the *seller* eating a free key, not a security or data-integrity breach). Deliberately deferred — revisit if/when real traffic makes it a live concern, via an order-time credit "reservation" that's released on payment failure/timeout.

**Step 7 — Migrations.** ✅ **Done.** `create_all()` + the startup advisory lock have been fully retired in favor of Alembic. The Docker container now runs `alembic upgrade head` before `uvicorn` starts (chained in the container's command/entrypoint, not racing it). Both directions were verified empirically, not just assumed: `alembic upgrade head` against an empty DB reproduces the full 8-table schema, and `alembic downgrade base` was confirmed to leave a genuinely clean database — including no orphaned Postgres ENUM types, which naive autogenerated downgrades are known to leave behind if not explicitly handled.

**Step 8 — Fraud service stub.** ✅ **Done and verified in Docker** (92/92 tests). `flag_if_suspicious(db, license_key_id, ip_address)` in `services/fraud_service.py` — counts distinct IPs against a key within a rolling window (`FRAUD_DISTINCT_IP_THRESHOLD=5`, `FRAUD_WINDOW_HOURS=1`) and logs a warning if exceeded. Wired into `key_service._record_audit`, gated to verify attempts only, inside a SAVEPOINT so a monitoring failure can never break a real verify call. **This is the seam the real ML model plugs into later** — the function signature and detection-only contract are meant to stay stable across that swap.

**Step 8b — Fraud ML model (not in the original numbered sequence — inserted after Step 8).** ✅ **Done and verified in Docker** (100/100 tests). `app/ml/feature_extraction.py` computes an 11-feature vector per license key (distinct IP/HWID/attempt counts over 1h & 24h windows, success ratios, cyclic hour-of-day, inter-arrival gap). `scripts/train_fraud_model.py` is a manual/offline trainer — fits a scikit-learn `IsolationForest`, serializes via `joblib`, writes a JSON sidecar (`trained_at`, `sample_count`, `contamination`). `fraud_service.flag_if_suspicious` keeps its exact Step 8 signature and contract — it now lazy-loads the model once (not per-request) and scores with it *only* if the model exists, its sidecar is valid, and `sample_count >= FRAUD_MODEL_MIN_TRAINING_SAMPLES` (500). Any missing model, corrupt sidecar, under-trained sample count, or inference error falls back to the exact, untouched Step 8 distinct-IP threshold — never raises, never blocks.

**Current status: running on the Step 8 threshold fallback, not the model.** A real-data training smoke test produced only 221 samples — under the 500 minimum — so the model is trained but intentionally dormant. This is expected, not a bug: `FRAUD_MODEL_MIN_TRAINING_SAMPLES=500` is a deliberate safety floor against a model trained on too little data producing low-confidence flags. Retrain periodically (`docker compose exec api python -m scripts.train_fraud_model`, weekly cadence recommended) — the model will activate automatically once accumulated `audit_logs` cross the threshold, with zero code change required.

**No route, response shape, or `openapi.yaml` change** — this step lives entirely inside `fraud_service.py`/`app/ml/`. Confirmed via the full regression suite passing unchanged (including `test_license_verify.py`, `test_key_race_condition.py`).

**🎉 Backend v1 is now feature-complete per this build order.** Everything from Step 1 through Step 8, plus Step 8b's fraud ML model, is built and verified in Docker with no known regressions. What's left is explicitly *not* part of this numbered sequence: frontend (§13, ready to hand to Dev), a `fraud_flags` table + admin visibility for what's currently log-only, the crypto core's XOR→real-cipher upgrade (§11.2, SECURITY.md), and deployment/infra-level admin gating.

---

## 10. Things that will bite you later if not decided now

- **Timezone handling:** store everything in UTC, always `TIMESTAMP WITH TIME ZONE` in Postgres, never naive datetimes. ✅ Followed as-built throughout.
- **What counts as "the file"** if a seller re-uploads a corrected version — still an open question, not yet hit in practice. Decide before a seller asks.
- **Refund flow:** when a transaction is refunded, does the associated `license_key` get `status=revoked` immediately? Recommended yes. Confirm this was wired into the Step 5 webhook handler's refund branch, or flag it as still-open if refunds weren't in Step 5's scope.
- **Multiple devices, legitimately:** still an accepted v1 limitation — a buyer can't use one key on two machines. Not yet revisited.
- **✅ NEW — the payment TOCTOU gap (Steps 5–6).** Documented in full in §9 above. Accepted, known, deliberately deferred — this is the canonical "decided and written down" example this section exists for. Don't let a future session rediscover this as a surprise; it's already been evaluated and consciously deprioritized.

---

## 11. Integration contract with the encryption/decryption tool (as-built)

The actual tools exist now — two C binaries, `encrypt.exe` and `decrypt.exe`, compiled with `gcc`. This section reflects what's real, not a hypothetical contract.

### 11.1 The real CLI contract

```
encrypt.exe <input_file> <output_file> <passkey>
decrypt.exe <encrypted_file> <output_file> <passkey>
```

Both take exactly 3 arguments. On success, exit code `0` and stdout prints `OK:<byte_count>` (e.g. `OK:184320`). No other stdout output. Non-zero exit codes, all currently mapped to a specific failure:

| Exit code | Meaning |
|---|---|
| `1` | Wrong argument count |
| `2` | Empty passkey |
| `3` | Cannot open input file |
| `4` | Cannot create output file |
| `5` | Write failure mid-stream |
| `6` | Read failure mid-stream |

Backend integration is a plain `subprocess.run([...], capture_output=True)` call — parse the return code first, then parse `OK:<n>` from stdout only if the return code is 0. **✅ Built as `app/services/crypto_service.py`** (Step 3) — currently wraps `decrypt` only, unit-tested with a mocked `subprocess.run`, and is compiled fresh for Linux inside the Docker image via a `gcc`+`libc6-dev` build step (the committed sources are Windows-authored; the pre-built `.exe` files are never used inside the container).

### 11.2 What the cipher actually is — and the resulting constraint on this system

**This matters for how you design around it, not just as a footnote.** The current implementation is a repeating-key XOR cipher (`buffer[i] ^= passkey[key_index]`, cycling through the passkey with modulo). This is a teaching-grade cipher, not a cryptographically secure one — it's vulnerable to known-plaintext attacks (many file formats have predictable headers, e.g. PDF's `%PDF-`), and the key is recoverable from a single sufficiently long ciphertext sample via frequency analysis, without ever touching your server or license system at all.

**What this means for the platform, concretely:** the license-key/HWID/audit-log system protects the *distribution and access-control* layer — who can request a decrypt, how many times, from which device — and that layer is sound regardless of the cipher underneath. But the cipher itself is the actual content-confidentiality guarantee, and right now that guarantee is weak. Flag this to whoever owns the crypto core as something to revisit before any real paying customer relies on it — not urgent for finishing the build, but not a permanent fixture either.

### 11.3 The `passkey` — how it maps to your license-key system

The C tool's third argument, `passkey`, is the actual symmetric key data — a plain string, XOR'd byte-for-byte against the file. This is **not** the same thing as the human-facing `key_string` (`SV-XXXX-...`) a buyer types in.

- `key_string` is what the buyer holds and what `license_keys.key_string` stores.
- `passkey` — stored as `encrypted_files.encryption_passkey` (✅ built), generated via `secrets.token_urlsafe(32)` at the time the seller's file listing is created. Every buyer of the same file needs the same passkey; what differs per buyer is their `license_keys` row governing *whether* they're allowed to fetch it.
- On a successful `/license/verify` (§5), the response's `decryption_key_material` field is this file's `encryption_passkey` directly (as-built — no KDF/derivation layer, since the current cipher doesn't support one).

### 11.4 Error codes — shared vocabulary between backend and the C tool's exit codes

| Shared `error_code` | Backend trigger (§5) | C tool trigger |
|---|---|---|
| `INVALID_KEY` | No matching `key_string`, or a `file_id` mismatch on an otherwise-valid key | — |
| `HWID_MISMATCH` | Bound to a different device | — |
| `USES_EXHAUSTED` | `uses_remaining = 0` | — |
| `KEY_REVOKED` | `status = revoked` | — |
| `TOKEN_EXPIRED` | `decrypt_tokens` expired/consumed/unknown | — |
| `FILE_IO_ERROR` | — | exit codes 3, 4, 5, 6 |
| `DECRYPTION_FAILED` | — | any other unexpected non-zero exit |
| `RATE_LIMITED` | Login rate limit exceeded (buyer/seller or admin) | — |
| `SELLER_OUT_OF_CREDITS` | Seller attempts a sale with no key-credits remaining (Step 5/6) | — |
| `UNAUTHORIZED` | Auth/role failures generally (incl. admin TOTP/IP-allowlist rejections) | — |
| `VALIDATION_ERROR` | Request body validation failures | — |

### 11.5 What's deliberately not built into these tools, and why that's fine for now

No `.vault` header, no embedded hash, no format versioning — the current binaries just XOR raw bytes start to finish. Rely on `encrypted_files.file_hash_sha256` as a declared value checked at upload time only.

### 11.6 Where these binaries live in the repo, and how Step 3 calls them

`tools/encrypt.c` and `tools/decrypt.c` live at the project root, a sibling of `app/`, `tests/`, `scripts/`, `Dockerfile`. **✅ Built:** the Dockerfile compiles both fresh for Linux (`gcc` + `libc6-dev`, output binaries without the `.exe` extension) — this was a real bug caught and fixed during Step 3 verification (missing `libc6-dev` meant `stdio.h` wasn't found on the first build attempt).

---

## 12. What NOT to build yet

Skip in v1, revisit only once the above is solid and tested: Celery/background jobs, Redis caching, WebSocket live admin updates, the Tauri client, a `fraud_flags` dedicated table + admin UI (Step 8b's model output stays log-only for now), multi-currency support, seller payout automation.

---

## 13. Frontend ↔ backend contract (Dev's Next.js web app)

Dev doesn't need to read §1–§12 in depth — this section is the complete interface he builds against. Everything below is a normal REST contract; the Next.js app never touches encryption, license keys' internal logic, or the database directly.

### 13.1 What each screen needs, endpoint by endpoint

**Login / register screens** → `POST /auth/register`, `POST /auth/login` (now accepts an optional `totp_code` — irrelevant for buyer/seller logins, required for admin), `POST /auth/refresh`.

**Seller dashboard** → `GET /seller/files`, `POST /seller/files`, `GET /seller/keys-remaining`, `POST /seller/buy-pack`.

**Buyer marketplace** → `GET /buyer/marketplace`, `GET /buyer/marketplace/{file_id}`, `POST /buyer/purchase`, `GET /buyer/my-keys`. **✅ Built and verified (Steps 5–6):** the full purchase→webhook→key-issuance journey works end-to-end.

**Admin panel** → see §13.4 — now describes an implemented system, not a plan. Dev should NOT build this screen against the same access patterns as the rest of the app: it needs a TOTP step in its own login flow (admin accounts only) and should treat 403s from `/admin/*` as expected/normal rather than a bug to work around.

### 13.2 The upload flow, precisely — this is where frontend and crypto-core meet

*(unchanged from original — not yet built as of this writing; confirm status before Dev starts on the seller upload screen.)*

### 13.3 Error handling contract

Every error response uses `{"error_code": "...", "message": "..."}`. The `error_code` enum has grown since the original draft — see §11.4 for the current full list, including `RATE_LIMITED` and `SELLER_OUT_OF_CREDITS` added during Steps 5–6.

### 13.4 The admin panel — status: ✅ implemented, not just planned

All seven items originally specified here are now built:

1. **Role check** — `get_current_admin`, ✅ built, checks the DB user's role (not the JWT claim).
2. **TOTP for admin accounts** — ✅ built. `pyotp`, optional `totp_code` on `/auth/login`, required and validated only when the target account is admin-role; an admin with no `totp_secret` cannot log in at all.
3. **Shorter admin session lifetime, no silent refresh** — ✅ built. `ADMIN_ACCESS_TOKEN_EXPIRE_MINUTES=15`; no refresh cookie issued to admin logins; `/auth/refresh` rejects admin-role users as a backstop.
4. **IP allowlisting for `/admin/*`** — ✅ built at the app level (`ADMIN_IP_ALLOWLIST`, real-peer-based, CIDR-aware). **Still needed at the infra level for production** (reverse proxy / Cloudflare Access / VPN) — the app-level check alone isn't sufficient once a real proxy sits in front of the app, since the app then only sees the proxy's own IP.
5. **`admin_action_logs` table** — ✅ built. Every admin login and every dispute-lookup call (success or 404) writes one row via `record_admin_action()`.
6. **Stricter admin-login rate limiting** — ✅ built. 3 attempts/15 min for admin accounts vs. 5/15 min for everyone else, separate buckets.
7. **No public path to the admin role** — ✅ holds, verified by test since Step 1 (`register` always forces `role=buyer`; the only way an admin account is ever created is a direct DB write in `scripts/seed_dev_data.py`).

*Done when (originally added to §9's step 4 completion criteria):* ✅ satisfied — a non-admin JWT gets `403` on every single `/admin/*` route with no exceptions (verified by test), an admin login without a valid TOTP code is rejected even with the correct password (verified by test), and there is no code path from any public endpoint that can create or promote a user to `admin` (verified by test since Step 1).

### 13.5 What Dev needs from you, this week

Once §13.1–13.3 are stable, hand Dev: the base API URL, the request/response shapes above (now reflecting the as-built system through Step 8b), and the `error_code` enum from §11.4 (now including `RATE_LIMITED` and `SELLER_OUT_OF_CREDITS`). The backend is substantially further along than "mock it and build in parallel" now implies — Dev can likely build against the real running API rather than mocks for most screens except the admin panel, which needs the TOTP-aware login flow designed specifically, not reused from the buyer/seller login screen. Note for Dev: Step 8b (fraud ML model) is a backend-internal change only — no route, request/response shape, or `openapi.yaml` change resulted from it, so it requires zero frontend awareness beyond knowing it exists.