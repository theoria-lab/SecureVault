Implement §9 Step 6 — Buyer marketplace/purchase journey + wire keys_remaining (prepaid seller credit model, per §4/§13.1 wording — Tushar confirmed). Steps 1-5 verified (74/74). No Step 7 Alembic. Do not touch license.py, key_service.py, or existing tests (add new ones).

Business rule — implement exactly: a seller's keys_remaining is a prepaid credit pool. Selling a license key consumes 1 credit from THAT FILE'S SELLER. Buying a key-pack (/seller/buy-pack) tops up the SELLER'S OWN keys_remaining. Block a buyer's purchase BEFORE payment if the seller has 0 credits — never take a buyer's money for an unfulfillable sale.

1. routes/buyer.py — add:
   - GET /buyer/marketplace?page=N: paginated (20/page), only is_active=True, public/no-auth.
   - GET /buyer/marketplace/{file_id}: single listing; 404 if missing or inactive.
   - GET /buyer/my-keys: current buyer's license_keys (auth required), per openapi's LicenseKeySummary.
   - Edit POST /buyer/purchase: before creating the Razorpay order, load the file's seller and check seller.keys_remaining > 0; else reject with new error_code SELLER_OUT_OF_CREDITS — add it to the shared enum in exceptions.py AND sync openapi.yaml's ErrorResponse enum.

2. routes/seller.py — add POST /seller/buy-pack: Razorpay order for a config-driven pack (settings.KEY_PACK_SIZE=50, settings.KEY_PACK_PRICE — pick a sensible value, name it clearly), transactions row with file_id=None, buyer_id=current seller's own id (per §4: "null for seller key-pack purchases"). Return {razorpay_order_id, amount} per openapi.

3. services/payment_service.py — extend handle_payment_captured, branch on txn.file_id:
   - None (key-pack purchase): increment that transaction's buyer_id user's keys_remaining by KEY_PACK_SIZE. No license_key minted.
   - Set (file purchase, existing path): mint the license_key as now, AND decrement the FILE'S SELLER's keys_remaining by 1 (floor at 0 — defense-in-depth even though step 1's pre-check should prevent going negative).
   Keep it inside the same row-locked, idempotent transaction as before.

## Tests
- test_marketplace.py: pagination excludes inactive files; single listing 404 on missing/inactive.
- test_my_keys.py: returns only the authenticated buyer's own keys.
- test_buy_pack.py: creates file_id=None transaction; webhook increments keys_remaining by KEY_PACK_SIZE, mints no key.
- test_purchase_blocked_when_seller_out_of_credits.py: seller keys_remaining=0 -> purchase rejected (SELLER_OUT_OF_CREDITS), no order/transaction created.
- Extend/add a webhook test confirming a normal file purchase still decrements the seller's keys_remaining by exactly 1 alongside minting the key.
- Mock Razorpay create_order as before.

## Verify (Docker only)
No new schema (keys_remaining column already exists) — full suite likely doesn't need down -v; state clearly whether a wipe was needed. Run new test files then full suite: docker-compose exec api pytest -v tests/.

## Definition of done
Full journey works end-to-end via API alone (browse -> purchase -> webhook -> my-keys shows the new key). keys_remaining correctly consumed/topped-up both directions; out-of-credits blocks purchase pre-payment. Full suite green, no regressions to 74. Summarize KEY_PACK_SIZE/PRICE chosen and the new error_code addition.