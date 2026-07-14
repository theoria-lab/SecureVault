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

</div>

> **Proprietary & source-available.** This repository is published for demonstration and evaluation only. It is **not** open source — see [LICENSE](./LICENSE). Please do not copy, reuse, or redistribute.

---

## Overview

SecureVault lets creators distribute software and digital assets under license. Every product is issued as an **encrypted artifact** unlocked by a **license key** with enforced usage limits, so buyers get controlled access and sellers keep control of their work. It ships with a buyer marketplace, a seller dashboard, a payments pipeline, fraud monitoring, and a full admin console.

## Features

### 🛒 Buyer marketplace
- Browse, search, filter, and sort licensed products.
- Purchase licenses through a secure checkout.
- Personal library of owned keys with remaining-use tracking.

### 📦 Seller dashboard
- Register encrypted products with metadata and integrity hashes.
- **Prepaid key-credit packs** in tiered bundles (e.g. *Starter* and a *Value* pack with bonus keys).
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
- Order creation plus **HMAC-verified payment webhooks** with idempotent, row-locked fulfillment.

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
| Infra | Docker, Docker Compose |

## Architecture

A **FastAPI** service exposes a typed, versioned API (auth, seller, buyer, licensing, payments, admin) backed by **PostgreSQL** with Alembic-managed migrations. A **Next.js** frontend delivers the buyer, seller, and admin experiences. Payments run through Razorpay with webhook-driven fulfillment, and a storage abstraction keeps the encrypted artifacts behind a clean seam. The whole stack runs locally with a single Docker Compose command.

## Status

Actively developed. The web platform (marketplace, seller, admin, payments, licensing, fraud monitoring) is functional; production hardening (production-grade cryptography, a desktop decryptor client, and cloud deployment) is on the roadmap.

---

<div align="center">

© 2026 Theoria Labs — All rights reserved.

</div>
