# SecureVault — Frontend Build Brief & Task Plan (for Dev)

This is your complete starting point. You don't need to read `IMPLEMENTATION_PLAN.md` in full — that's Tushar's backend spec. This document plus `openapi.yaml` (attached separately) is everything you need to build the Next.js app.

---

## 1. What this product actually does (context, so the screens make sense)

SecureVault lets a **seller** upload a file once (encrypted), list it for sale. A **buyer** pays and gets a **license key** — a code like `SV-7F2A-9K1D-3M8Q-XZ01`. That key lets them decrypt the file a limited number of times, locked to one device. Every attempt to use a key — successful or not — gets logged, so if a buyer says "my key didn't work," there's a real record to check.

You're building the web app around this: register/login, seller dashboard (upload + track sales), buyer marketplace (browse + purchase + view owned keys), and an admin panel (dispute lookup).

**You never touch encryption, license-key logic, or the database.** Your app only talks to the REST API described below.

---

## 2. Base setup

- **API base URL:** `http://localhost:8000` for local dev (Tushar will give you the deployed URL later).
- **Full API contract:** `openapi.yaml` — import into Postman or Swagger UI to explore every endpoint, request/response shape, and status code before you write a line of frontend code. This file is the source of truth for exact field names — don't guess or improvise a shape.
- **Every error response looks like this, always:**
  ```json
  { "error_code": "HWID_MISMATCH", "message": "This key is already bound to a different device." }
  ```
  Build **one** error handler/parser for this shape and reuse it everywhere — you never need a different parser per endpoint.

**Full `error_code` values you'll encounter:** `INVALID_KEY`, `HWID_MISMATCH`, `USES_EXHAUSTED`, `KEY_REVOKED`, `TOKEN_EXPIRED`, `RATE_LIMITED`, `SELLER_OUT_OF_CREDITS`, `UNAUTHORIZED`, `VALIDATION_ERROR`.

---

## 3. Auth — how login works (read this before building the login screen)

- `POST /auth/register` — buyer/seller only. There is no public way to create an admin account (intentional — admins are seeded manually on the backend).
- `POST /auth/login` — takes `email`, `password`, and an **optional** `totp_code` field.
  - For normal buyer/seller accounts: ignore `totp_code` entirely, just email + password.
  - For admin accounts: `totp_code` is **required**. See §6 below — admin login is a separate screen, not a checkbox on this one.
- Access token: JWT, put in `Authorization: Bearer <token>` header on every authenticated call.
- Refresh: buyer/seller sessions auto-refresh via an httpOnly cookie (`POST /auth/refresh`) — you don't manage this cookie yourself, the browser handles it. **Admin sessions do NOT get a refresh cookie** — if an admin's 15-minute session expires, they just log in again fully (password + TOTP). Don't build a silent-refresh flow for the admin panel; it won't work by design.
- Rate limiting exists on login (5 attempts/15min normal, 3/15min admin) — a `429` with `error_code: RATE_LIMITED` is a real, expected response, not a bug to route around.

---

## 4. Screens, endpoint by endpoint

### Login / Register
- `POST /auth/register` → `{ email, password }`
- `POST /auth/login` → `{ email, password, totp_code? }`
- `POST /auth/refresh` → no body, relies on cookie

### Seller Dashboard
- `GET /seller/files` — list seller's uploaded files
- `POST /seller/files` — register file metadata (title, price, storage_key, declared_hash)
- `POST /seller/upload-url` — get a pre-signed URL to upload the actual encrypted file to storage
- `GET /seller/keys-remaining` — seller's key-credit balance
- `POST /seller/buy-pack` — buy more key credits (returns a Razorpay order)

⚠️ **See §7 below — confirm the upload flow's real status with Tushar before building this screen.** The two endpoints above exist in the contract, but whether the full upload pipeline is wired end-to-end yet needs a direct check.

### Buyer Marketplace
- `GET /buyer/marketplace?page=1` — public, paginated listings (no auth needed)
- `GET /buyer/marketplace/{file_id}` — single listing detail (public)
- `POST /buyer/purchase` → `{ file_id }` — returns a Razorpay order. **Can return `409 SELLER_OUT_OF_CREDITS`** — handle this as a real, expected state (show "this seller is temporarily out of stock," not a generic error page).
- `GET /buyer/my-keys` — buyer's purchased license keys, with `status` (`active`/`exhausted`/`revoked`) and `uses_remaining` — show these clearly, this is what buyers check when something feels wrong.

### Admin Panel — build this last, treat it as its own mini-app (see §6)
- `GET /admin/disputes/{key_string}` — full audit trail for a key. Returns `403` for non-admins and `404` if the key doesn't exist — both are normal, expected responses.

---

## 5. The license verify/decrypt flow — you probably don't build this

`POST /license/verify` and `POST /license/confirm-decrypt` are called by the **decryptor client** (a separate desktop app, not your Next.js app) when a buyer actually tries to open their file. Unless Tushar tells you otherwise, your web app doesn't call these directly — just know they exist so `GET /buyer/my-keys`'s `uses_remaining` makes sense (it changes because of calls happening outside your app).

---

## 6. Admin panel — do NOT reuse the buyer/seller login screen

This is the one place where copy-pasting your normal auth flow will break things:

- Build a **separate login form** for admin that always shows the `totp_code` field (a 6-digit code from an authenticator app).
- A wrong password AND a wrong/missing TOTP code return the **identical** generic `401` — you cannot tell the user which part was wrong. Don't try to build "wrong password" vs "wrong code" messaging; show one generic "invalid credentials" message.
- Getting a `403` from any `/admin/*` route just means "not an admin" — this is expected behavior for any non-admin token, not an error state to debug.
- No silent token refresh for admins (see §3) — if their session expires mid-use, they see a normal "please log in again" flow, full stop.

---

## 7. Open question — confirm with Tushar before starting seller upload screen

The seller upload flow (seller picks a file → it gets encrypted → uploaded to storage → metadata registered) may or may not be fully wired end-to-end on the backend yet as of this handoff. **Ask Tushar directly: "Is the full upload pipeline (§13.2) working, or should I stub/mock this call for now?"** Don't assume either way — build everything else first if this is still open, and come back to the seller upload screen once it's confirmed ready.

---

## 8. Two things that are NOT frontend bugs if you notice them

1. **Fraud detection logs** — the backend has an internal fraud-monitoring hook running quietly in the background. It's currently in a "dormant" state (not enough traffic yet to activate its ML model) and falls back to a simple rule. This never affects any API response you see — it's purely a backend logging thing. If you ever hear about "fraud flags" in a log, it's expected, not something you need to build UI for (no fraud-related endpoint exists yet).
2. **`/admin/*` returning 403** for a logged-in buyer/seller token — this is correct, not a permissions bug on your end.

---

## 9. Suggested build order

1. Auth screens (register, login, refresh) — buyer/seller only, get this working against the real API first.
2. Buyer marketplace (browse, view listing, purchase, my-keys) — the fullest end-to-end journey, good for validating your API client/error handling early.
3. Seller dashboard — files list, keys-remaining, buy-pack. Hold off on the upload screen until §7 is confirmed.
4. Admin panel — build last, as its own isolated flow per §6.

---

## 10. What you need from Tushar before/while starting

- [ ] `openapi.yaml` file (attached)
- [ ] Confirmation on §7 (upload pipeline status)
- [ ] Deployed API base URL, once available (using `localhost:8000` until then)
- [ ] Any test/seed credentials for a buyer, seller, and admin account to log in with during development