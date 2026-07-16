# SecureVault — Deployment Guide (100% free tier)

Free-forever stack, **no card required**: **Neon** (Postgres) + **Render** (backend)
+ **Vercel** (frontend). Trade-off is convenience, not money: free instances sleep
when idle, so the first request after a quiet spell is slow (~30–60s), then normal.

## Accounts (all free, no card)
- **Neon** (neon.tech) — free-forever Postgres.
- **Render** (render.com) — free web service for the backend.
- **Vercel** (vercel.com) — free hosting for the frontend.

## 1. Database — Neon (free forever)
1. neon.tech → sign up → **Create project** (name it `securevault`).
2. Copy the **connection string** — looks like
   `postgresql://user:pass@ep-xxx.neon.tech/dbname?sslmode=require`.
   You'll paste it into Render as `DATABASE_URL` (the app normalizes the scheme automatically).

## 2. Backend — Render (free)
1. Render → **New → Blueprint** → select this repo (it reads `render.yaml` and makes the
   free **securevault-api** web service).
2. Set these env vars on the service:
   - `DATABASE_URL` → the Neon string from step 1
   - `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`
   - `CORS_ORIGINS` → your Vercel URL (fill in after step 3)
   (`SECRET_KEY` / `JWT_SECRET_KEY` auto-generate.)
3. Deploy. Migrations run on boot. Check `https://<api>.onrender.com/health` → `{"status":"ok"}`.
4. Seed the admin — service → **Shell**: `python -m scripts.seed_dev_data`
   (prints the admin TOTP provisioning URI; scan it into your authenticator).

## 3. Frontend — Vercel (free)
1. Vercel → **New Project** → import this repo → **Root Directory** = `frontend`.
2. Env vars:
   - `NEXT_PUBLIC_API_BASE_URL` → your Render API URL (e.g. `https://securevault-api.onrender.com`)
   - `NEXT_PUBLIC_RAZORPAY_KEY_ID` → your Razorpay Key Id
3. Deploy, note the URL, then set it as `CORS_ORIGINS` on Render and redeploy the API.

## 4. Razorpay webhook (auto-crediting — no ngrok needed once live)
Razorpay dashboard → **Settings → Webhooks → Add**:
- URL: `https://<api>.onrender.com/payment/webhook`
- Secret: the same value as `RAZORPAY_WEBHOOK_SECRET`
- Event: **payment.captured**

## Free-tier notes
- Render free web + Neon free DB **sleep when idle** → first request after a quiet
  period is slow (~30–60s), then normal. **Cost: $0.**
- Upgrading either (a few $/mo) later removes the sleep — optional, not required.
- Storage is local disk; crypto is the v1 placeholder (the desktop client is the next build).

## Other hosts
Any Docker host works (Railway, Fly.io, Koyeb, a VPS): build `backend/Dockerfile`, supply a
Postgres `DATABASE_URL`, set the same env vars, and run `alembic upgrade head` before uvicorn.
