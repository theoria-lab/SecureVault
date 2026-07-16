<div align="center">

# 🔐 SecureVault

**A DRM & software-licensing platform** — sell digital products protected by hardware-bound license keys, with a full marketplace, seller tooling, payments, and an administrative control plane.

![FastAPI](https://img.shields.io/badge/FastAPI-009688?style=flat-square&logo=fastapi&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-000000?style=flat-square&logo=nextdotjs&logoColor=white)
![React](https://img.shields.io/badge/React-20232A?style=flat-square&logo=react&logoColor=61DAFB)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=flat-square&logo=postgresql&logoColor=white)
![SQLAlchemy](https://img.shields.io/badge/SQLAlchemy-D71F00?style=flat-square)
![Razorpay](https://img.shields.io/badge/Payments-Razorpay-0C2451?style=flat-square&logo=razorpay&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-2496ED?style=flat-square&logo=docker&logoColor=white)
![License](https://img.shields.io/badge/License-Proprietary-red?style=flat-square)

### 🔗 [**Live Demo**](https://securevault-eosin.vercel.app) &nbsp;·&nbsp; hosted free-tier — the API may take ~30s to wake on first load

</div>

> **Proprietary & source-available.** This repository is published for demonstration and evaluation only. It is **not** open source — see [LICENSE](./LICENSE). Please do not copy, reuse, or redistribute.

---

## Overview

SecureVault lets creators distribute software and digital assets under license. Every product is issued as an **encrypted artifact** unlocked by a **license key** with enforced usage limits, so buyers get controlled access and sellers keep control of their work. It ships with a buyer marketplace, a seller dashboard, a payments pipeline, fraud monitoring, and a full admin console — deployed and running end to end.

## Features

### 🛒 Buyer marketplace
- Browse, search, filter, and sort licensed products.
- Purchase licenses through a secure Razorpay checkout.
- Personal library of owned keys with remaining-use tracking.

### 📦 Seller dashboard
- Register products with metadata, integrity hashes, and a real file upload.
- **Prepaid key-credit packs** in tiered bundles — *Starter* (5 keys) and *Value* (12 keys, 2 free).
- Live sales, credit balance, and listing management.

### 🛡️ Admin control plane
- User management with suspend / reactivate.
- **Live-editable commission brackets** and a **per-transaction commission ledger** for auditing platform revenue.
- License **dispute lookup** with a complete, time-ordered audit trail.
- Full oversight of every listing and issued key, with seller attribution.

### 🔑 Licensing & security
- Hardware-bound license keys with per-key decrypt limits.
- JWT access/refresh authentication (refresh tokens as httpOnly cookies).
- **Admin 2FA (TOTP)**, shorter admin sessions, and stricter admin rate limiting.
- Login rate limiting and a shared, typed error contract.

### 💳 Payments
- Razorpay order creation plus **HMAC-verified webhooks** with idempotent, row-locked fulfillment.

### 🤖 Fraud monitoring
- Anomaly detection on license-verification behavior (IsolationForest) with a threshold fallback.

## Tech stack

| Layer | Technologies |
|-------|--------------|
| Backend | Python, FastAPI, SQLAlchemy, Alembic, Pydantic |
| Database | PostgreSQL |
| Frontend | Next.js, React |
| Auth | JWT, TOTP (2FA), bcrypt |
| Payments | Razorpay |
| ML | scikit-learn |
| Infra & Deploy | Docker · Render (API) · Neon (Postgres) · Vercel (web) |

## Architecture

A **FastAPI** service exposes a typed, versioned API (auth, seller, buyer, licensing, payments, admin) backed by **PostgreSQL** with Alembic-managed migrations. A **Next.js** frontend delivers the buyer, seller, and admin experiences. Payments run through Razorpay with webhook-driven fulfillment, and a storage abstraction keeps the encrypted artifacts behind a clean seam. It runs locally with a single Docker Compose command and is deployed on a free-tier cloud stack (Render + Neon + Vercel).

## Status

**Live in production.** The web platform — marketplace, seller and admin consoles, payments, license issuance + verification, and fraud monitoring — is deployed and functional.

On the roadmap (the DRM *enforcement* layer): production-grade **AES-GCM** encryption and a **desktop decryptor client** that unlocks licensed files on the buyer's device.

---

<div align="center">

© 2026 Theoria Labs — All rights reserved.

</div>
