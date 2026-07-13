Clean up two minor items flagged after §13.4 admin-hardening pass. Steps 1-4 + §13.4 verified (65/65 in Docker). Do not touch anything else — no Step 5 work.

1. openapi.yaml sync: the LoginRequest schema is missing the totp_code field that /auth/login actually accepts (added in §13.4). Add it as an optional string field, matching how the existing request/response schemas are documented in this file. Confirm no other schemas drifted from §13.4 changes (e.g. login response, admin routes) while you're in there.

2. init_db race condition: seed_dev_data.py and the container startup's create_all() can race when both run near-simultaneously on docker-compose up, currently harmless because retry resolves it. Make this non-racy properly: either (a) have the seed script wait/retry with backoff until it confirms the schema exists before inserting, or (b) have startup do create_all() with a lock/checkfirst guard so seed never runs concurrently with it — pick whichever fits the existing startup/seed code better, and explain why in your summary. Do not introduce Alembic here — that's Step 7's job, this is just a stopgap fix for the current create_all()-based flow.

## Verify (Docker only)
docker-compose down -v, then docker-compose up --build -d, then seed, then full suite: docker-compose exec api pytest -v tests/. Also manually confirm the race is gone by starting the seed script and app startup close together a couple of times (or explain how your fix makes the race structurally impossible rather than just less likely).

## Definition of done
openapi.yaml matches actual API behavior. Race condition fixed (not just narrowed). Full suite still green, no regressions to the 65. Summarize what you changed and why.