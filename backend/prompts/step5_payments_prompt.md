Implement §9 Step 5 — Payments — per IMPLEMENTATION_PLAN.md §4/§5, SECURITY.md. Steps 1-4 + §13.4 + cleanup verified (65/65). No Step 6 marketplace/browsing, no Step 7 Alembic.

Scope note: Step 5's done-criteria needs a signed test-mode payment to produce one license_keys row, which needs an order to exist first. Build ONLY a minimal POST /buyer/purchase (creates transactions row + Razorpay order) — do NOT build /buyer/marketplace, /buyer/marketplace/{file_id}, /buyer/my-keys (Step 6). Do NOT wire /seller/buy-pack's keys_remaining logic — that mapping isn't spec'd; flag as open question, don't invent it.

1. models/transaction.py — per §4: id UUID PK, buyer_id FK users, file_id FK encrypted_files (nullable), license_key_id FK license_keys (nullable, ON DELETE SET NULL — audit survives, same pattern as admin_action_logs), razorpay_order_id, razorpay_payment_id (nullable), amount, status ENUM(created, paid, failed, refunded), created_at.

2. config.py — RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET (env-driven, no hardcoding). Add razorpay to requirements.txt.

3. services/payment_service.py:
   - create_order(amount, receipt) — Razorpay order API, returns order_id.
   - verify_webhook_signature(raw_body: bytes, signature: str) — HMAC-SHA256 over raw_body with RAZORPAY_WEBHOOK_SECRET, hmac.compare_digest. Never trust unsigned/mismatched body.

4. routes/payment.py — POST /payment/webhook:
   - Read raw body (not parsed JSON) for signature check FIRST, before touching payload contents.
   - Bad/missing signature → reject, zero DB writes.
   - Real payload shape (confirmed from Razorpay docs): {"event": "payment.captured", "payload": {"payment": {"entity": {"id": "pay_...", "order_id": "order_...", "amount": <paise>, "status": "captured"}}}}. Signature arrives in the X-Razorpay-Signature header.
   - On valid signature + event=="payment.captured": look up transactions by razorpay_order_id (payload.payment.entity.order_id). If already status=paid, no-op 200 (Razorpay retries webhooks — idempotency required). Else in one transaction: status=paid, set razorpay_payment_id (payload.payment.entity.id), generate a license_key via key_service for (buyer_id, file_id), link transactions.license_key_id, commit.
   - Unknown/irrelevant events → 200 no-op, don't error.

5. routes/buyer.py — ONLY POST /buyer/purchase: validate file_id exists + is_active, create transactions row (status=created) + Razorpay order via payment_service, return {razorpay_order_id, amount} per openapi.yaml. No GET routes yet.

## Tests
- test_payment_webhook.py: missing signature → rejected, 0 rows touched. Tampered signature → rejected. Valid signature + payment.captured for known transaction → status=paid, exactly one new license_keys row, correctly linked. Replayed webhook on already-paid transaction → still exactly one license_keys row (idempotent). Unknown event + valid signature → 200, no state change.
- test_buyer_purchase.py: inactive/nonexistent file_id → 404; valid file_id → transactions row status=created + razorpay_order_id set.
- Mock Razorpay's HTTP calls (order creation) in tests — don't hit real API. State how you mocked it, and describe the manual steps needed for real test-mode sandbox verification (test API keys, ngrok for local webhook delivery) since Docker/pytest can't do that alone.

## Verify (Docker only)
New transactions table — down -v, rebuild, state the wipe. Seed if needed. Run new test files then full suite: docker-compose exec api pytest -v tests/.

## Definition of done
All 5 items built + tested, full suite green, no regressions to 65. Summarize: Razorpay mocking approach, exact webhook payload shape coded against, idempotency approach, and explicitly flag keys_remaining↔license-key mapping as open for me to decide before Step 6.