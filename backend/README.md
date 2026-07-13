# SecureVault — DRM & Licensing Platform

A digital rights management platform: sellers encrypt a file once, distribute it freely, and buyers pay for a license key that unlocks a limited number of decrypts on a bound device. Every attempt — successful or not — is logged immutably, so disputes ("the key didn't work, refund me") can be resolved with actual proof instead of trust.

## Team

| Person | Owns | Docs to read |
|---|---|---|
| **Tushar** | Backend, database, deployment | `IMPLEMENTATION_PLAN.md` (all of it) |
| **Dev** | Frontend — Next.js web app | `IMPLEMENTATION_PLAN.md` §13 only, `openapi.yaml` |
| **Tushar Aggarwal** | Encryption/decryption core (Rust), HWID binding | `IMPLEMENTATION_PLAN.md` §11 only |

## How the docs fit together

- **`IMPLEMENTATION_PLAN.md`** — the source of truth. Full schema, the verify/confirm decrypt flow, build order, and the integration contracts with both the crypto core and the frontend. If something isn't in here, it isn't decided yet — don't assume, ask.
- **`openapi.yaml`** — machine-readable version of the API contract in §5/§13. Import into Postman or Swagger UI to explore or mock the API before the backend is built.
- **`SECURITY.md`** — threat model and how to report a vulnerability, including ones found by any of the three of us during development.

## Status

Backend v1 is **feature-complete** — all 8 steps of `IMPLEMENTATION_PLAN.md` §9 are done and verified in Docker, including the §13.4 admin-hardening pass, Alembic migrations, and Step 8b's fraud ML model (100/100 tests). Crypto core (Tushar Aggarwal's XOR-cipher tools) is integrated and compiling inside the Docker image; it's a known, documented v1 simplification, not production-grade cryptography yet (see `SECURITY.md`). Frontend has not started — the §13 contract is stable and Dev can build against the real running API for most screens.

**What's left, not part of the numbered build order:** the `fraud_flags` dedicated table + admin UI (currently log-only), the crypto core's cipher upgrade, frontend build-out, and deployment (including the infra-level admin IP/VPN gating that the app-level allowlist alone doesn't replace).

**Fraud detection status (Step 8b, done):** the real ML piece — an unsupervised `IsolationForest` — is built, tested, and trains from real `audit_logs` data, but is currently running on the Step 8 distinct-IP threshold fallback because there isn't yet enough traffic (`sample_count` below `FRAUD_MODEL_MIN_TRAINING_SAMPLES=500`) for the model to activate. Retrain periodically (`docker compose exec api python -m scripts.train_fraud_model`, weekly cadence recommended); it turns on automatically once there's enough history, no code change needed.

**Two known, deliberately-accepted risks worth reading before continuing:** `IMPLEMENTATION_PLAN.md` §9/§10 documents a payment TOCTOU gap (a seller's credit balance can theoretically be over-spent by two near-simultaneous genuine purchases), and `SECURITY.md`'s Information Disclosure section documents that the current XOR cipher has no key-derivation step, so a DB breach would expose usable decryption keys directly. Both are evaluated, low-priority for now, and documented so neither gets rediscovered as a surprise.

## Tech stack (short version)

Backend: Python, FastAPI, PostgreSQL, SQLAlchemy (sync). Crypto core: Rust. Frontend: Next.js, React. Desktop decryptor: Tauri. Payments: Razorpay. Full rationale for each choice is in `IMPLEMENTATION_PLAN.md` §2 and §3.

## Setup — run the full stack locally

Two processes: the API (this repo, via Docker) and the web app (`../dev_frontend`, Next.js).

### 1. Backend API + database (Docker)

```
cd secure_vault
docker compose up --build
```

- API: `http://localhost:8000` · Swagger: `http://localhost:8000/docs` · Health: `http://localhost:8000/health`
- Boots Postgres, applies Alembic migrations, then serves uvicorn. Secrets load from `.env` (git-ignored; `.env.example` lists the names).
- Optional seed data: `docker compose exec api python -m scripts.seed_dev_data`

### 2. Frontend web app (Next.js)

```
cd dev_frontend
npm install
npm run dev
```

- App: `http://localhost:3000`. It calls the API at `NEXT_PUBLIC_API_BASE_URL` (defaults to `http://localhost:8000`, set in `dev_frontend/.env.local`).
- Runs against the real backend by default. The built-in Demo Controller can switch to a self-contained localStorage mock if you want to click around without the API.

### Notes

- **Payments:** `/buyer/purchase` and `/seller/buy-pack` need real Razorpay **test** keys in `secure_vault/.env` (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`). Everything else works without them.
- **Admin panel:** dispute lookup (`GET /admin/disputes/{key}`) is a real backend endpoint. The user-management and commission-rate screens call endpoints that currently exist only in the frontend mock, so those sub-features run in demo mode only for now.