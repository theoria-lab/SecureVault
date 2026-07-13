# SecureVault

A DRM and licensing platform. A seller encrypts a file once and distributes it freely; a buyer pays for a **license key** that unlocks a limited number of decrypts, bound to a single device. Every decrypt attempt (success or failure) is logged immutably, so disputes are settled with proof instead of trust.

## Monorepo layout

| Path | What it is |
|------|------------|
| `backend/`  | FastAPI + PostgreSQL API: auth, marketplace, licensing, payments (Razorpay), and a fraud-monitoring ML hook. Runs in Docker. |
| `frontend/` | Next.js 14 web app: auth, seller dashboard, buyer marketplace, and the admin panel. |

Deep docs live in the subfolders: `backend/IMPLEMENTATION_PLAN.md` (source of truth), `backend/openapi.yaml` (API contract), `frontend/FrontendBrief.md`.

## Run it locally

**Backend (API + database, one command):**
```
cd backend
docker compose up --build
```
API: `http://localhost:8000` · Swagger: `/docs` · Health: `/health`

**Frontend (web app):**
```
cd frontend
npm install
npm run dev
```
App: `http://localhost:3000` (calls the API via `NEXT_PUBLIC_API_BASE_URL`, default `http://localhost:8000`).

## Secrets

All secrets live in **git-ignored** env files and are never committed:
- `backend/.env` — see `backend/.env.example` for the variable names.
- `frontend/.env.local`

Add your Razorpay **test** keys to `backend/.env` (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`) to enable the purchase / buy-pack flows. Everything else runs without them.

## Tech stack

FastAPI · PostgreSQL · SQLAlchemy · Alembic · Razorpay · scikit-learn (fraud ML) · Next.js · React. Crypto core (Rust) and desktop decryptor (Tauri) are separate components.

## Team

Backend / database / deployment · Frontend (Next.js) · Encryption core (Rust) + HWID binding. Roles and ownership are detailed in `backend/README.md`.
