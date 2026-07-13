Implement §9 Step 7 — Alembic migrations, replacing create_all()+advisory-lock entirely. Steps 1-6 verified (87/87). Schema stable (7 tables: users, encrypted_files, license_keys, decrypt_tokens, audit_logs, admin_action_logs, transactions + enums). No Step 8 work. Do not modify license.py, key_service.py, existing tests, or any model column (describe schema exactly as-is, no cleanup/renaming).

1. alembic init alembic (check repo convention first). Configure env.py: import Base from app.core.database + all models from app.models (autogenerate needs every table), read DB URL from settings (env-driven, not hardcoded in alembic.ini).

2. Autogenerate the baseline migration against the current create_all()-produced schema. Review for correctness: all 7 tables, all FKs (admin_action_logs.admin_user_id and transactions.license_key_id ON DELETE SET NULL especially), all enums (Postgres ENUM types need explicit create/drop — autogenerate often misses the drop in downgrade), all unique/indexed columns (key_string, razorpay_order_id, email). Hand-fix anything wrong, don't accept blindly.

3. Remove init_db()/create_all() + the advisory lock from app/main.py's lifespan — app assumes schema exists via migrations now. Keep the DB-readiness retry loop (Postgres connection wait), drop only the create_all()/lock portion.

4. Docker: api service must run `alembic upgrade head` BEFORE uvicorn starts — entrypoint.sh or command chaining (alembic upgrade head && uvicorn ...) in docker-compose.yml.

5. scripts/seed_dev_data.py: remove its init_db()/create_all() call — assume schema exists, just insert data.

## Verify (Docker only)
Schema-management change: down -v (state wipe), rebuild, confirm logs show alembic upgrade head running before uvicorn, seed, full suite: docker-compose exec api pytest tests/.

Test BOTH directions (§9 requires it):
- alembic upgrade head on empty DB → schema matches old create_all() output (spot-check via psql \dt/\d or a script comparing table/column sets).
- alembic downgrade base → all 7 tables gone, NO leftover enum types (check specifically — Postgres enums can survive naive downgrades). Then alembic upgrade head again to restore + re-seed.

## Definition of done
upgrade head from empty = full schema; downgrade base = verified-clean empty DB, no orphaned enums; full suite green, no regressions to 87; Docker startup order (migrate-then-serve) confirmed via logs. Summarize: autogenerate mistakes hand-fixed, how downgrade-clean was verified, exact entrypoint/command change in docker-compose.yml.