Implement Step 4 from IMPLEMENTATION_PLAN.md §9 only — nothing beyond it. Re-read §5, §9 Step 4, and §13.4 in full before writing anything. Steps 1-3 are built and verified (46/46 tests in Docker).

Scope note: audit logging itself already works correctly (Step 3 writes exactly one row per §5 branch). Step 4's actual new work is the admin-facing side.

Scope:
- app/core/deps.py — add get_current_admin (decode JWT, load user, require role == admin, else 403 UNAUTHORIZED). No TOTP or extra rate-limiting yet — that's a later §13.4 hardening pass; flag it as an open question if you think it's needed now.
- app/schemas/admin.py — response schema matching openapi.yaml's AuditLogEntry array shape.
- app/routes/admin.py — GET /admin/disputes/{key_string}: requires get_current_admin, 404 if key_string doesn't exist, else every audit_logs row for that key ordered by created_at ascending. Decide how to handle key_strings that only appear via attempted_key_string (invalid attempts, never a real key) — state your reasoning rather than silently picking one.
- app/main.py — register the admin router.
- scripts/seed_dev_data.py — extend to also create one admin user idempotently via direct DB/ORM write (never a route).
- tests/test_admin_disputes.py — non-admin gets 403 with no exceptions; admin gets a correctly time-ordered complete trail for a key with a real mixed success/failure history; a key with zero history returns an empty list; nonexistent key_string per your decision above.

Definition of done: full suite passes via docker-compose exec api pytest -v tests/ — run it and show output. Do not start Step 5 or anything else from §13. Stop after Step 4 and summarize what you built, your judgment calls, and open questions.