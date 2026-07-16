# SecureVault — Deployment Guide

Ship the web platform: **backend + Postgres on Render**, **frontend on Vercel**.
Everything is env-driven — no code changes needed to deploy.

## Prerequisites (your accounts)
- This GitHub repo (done).
- A **Render** account (render.com) — backend + managed Postgres.
- A **Vercel** account (vercel.com) — Next.js frontend.
- Razorpay keys (test, or LIVE once your account is KYC-activated).

## 1. Backend + database (Render)
1. Render dashboard → **New → Blueprint** → select this repo. It reads `render.yaml`
   and provisions the **securevault-api** web service + **securevault-db** Postgres.
2. `SECRET_KEY` and `JWT_SECRET_KEY` are auto-generated (distinct). In the service's
   **Environment** tab, set the remaining secrets:
   - `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
   - `CORS_ORIGINS` → your Vercel URL (fill in after step 2)
3. Deploy. Migrations run automatically (`alembic upgrade head`) on boot.
   Verify: `https://<your-api>.onrender.com/health` → `{"status":"ok"}`.
4. Seed the first admin — service → **Shell**:
   ```
   python -m scripts.seed_dev_data
   ```
   It prints the admin TOTP provisioning URI; scan it into your authenticator app.

## 2. Frontend (Vercel)
1. Vercel → **New Project** → import this repo → **Root Directory** = `frontend`.
2. Environment Variables:
   - `NEXT_PUBLIC_API_BASE_URL` → your Render API URL (e.g. `https://securevault-api.onrender.com`)
   - `NEXT_PUBLIC_RAZORPAY_KEY_ID` → your Razorpay Key Id
3. Deploy and note the URL (e.g. `https://securevault.vercel.app`).
4. Back on Render, set `CORS_ORIGINS` to that URL and redeploy the API.

## 3. Razorpay webhook (auto-crediting — works now, no ngrok!)
A deployed backend has a real public URL, so the payment webhook works end to end:
1. Razorpay dashboard → **Settings → Webhooks → Add New Webhook**.
2. URL: `https://<your-api>.onrender.com/payment/webhook`
3. Secret: the same value as `RAZORPAY_WEBHOOK_SECRET`.
4. Subscribe to the **payment.captured** event.
A completed payment now automatically grants credits / issues license keys.

## 4. Post-deploy checks
- `GET /health` → 200.
- Register a buyer/seller and log in.
- Seller → buy a pack → Razorpay popup → pay with a test card → credits land via the webhook.
- Admin panel → users, commission ledger, listings/keys oversight.

## Notes & limits
- **Storage** is local disk (`STORAGE_BACKEND=local`) — fine to launch, but uploaded
  blobs live on the instance. For durable storage, implement the S3/R2 backend in
  `backend/app/services/storage_service.py` and set `STORAGE_BACKEND=s3` + credentials.
- **Crypto** is the v1 placeholder; the real AES-GCM core + the desktop decryptor
  client are the next build. The web platform is fully functional without them.
- **Cost:** Render/Vercel have free tiers (with sleep); paid starter plans are a few
  dollars/month. Check each provider for current pricing.

## Other hosts
Any Docker host works (Railway, Fly.io, a VPS): build `backend/Dockerfile`, provide a
Postgres `DATABASE_URL`, set the same env vars, and run
`alembic upgrade head` before `uvicorn app.main:app`.
