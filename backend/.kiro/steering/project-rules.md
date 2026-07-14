# SecureVault — Persistent Project Rules

These rules apply to every /goal in this project, regardless of which step is being implemented. IMPLEMENTATION_PLAN.md is the source of truth for what to build — this file governs *how* to build it.

## Docker-only verification — no exceptions
Docker and WSL2 are fully working on this machine. All builds and test runs happen via `docker-compose` / `docker-compose exec`. If the Docker daemon is unreachable from your sandbox specifically, say so explicitly and stop — do not fall back to a host-Postgres workaround, do not claim tests pass without running them. The user will run the Docker commands themselves in their own terminal if your sandbox can't reach the daemon.

## Ask, don't silently improvise
Where IMPLEMENTATION_PLAN.md, openapi.yaml, SECURITY.md, or a prompt already made a decision, use it exactly as written — even if you'd choose differently. Where something isn't specified, stop and ask, or implement your best reasoning AND flag it explicitly as an assumption in your summary. Never silently pick a convention on a security-relevant decision.

## Restricted files — ask before touching
Once a step's tests pass, its files are locked unless a genuine bug is found (ask first, don't just "improve" working code):
- app/core/config.py, database.py, security.py, deps.py, rate_limit.py
- app/routes/auth.py, app/routes/seller.py, app/routes/license.py
- app/services/key_service.py (once Step 3 is verified)
- tests/test_auth.py, tests/test_seller_files.py, tests/test_key_generation.py, tests/test_license_verify.py, tests/test_key_race_condition.py

## No public path to admin
No route, parameter, or code path anywhere may set or change a user's role to `admin`. The only sanctioned way an admin account is created is a direct DB/ORM write in scripts/seed_dev_data.py — never through an API call. Public registration MAY create a `buyer` or `seller` (the caller chooses via the optional `role` field); `admin` is rejected outright — the schema constrains `role` to a `buyer|seller` Literal and the route re-checks with a defense-in-depth guard. The admin-never invariant is the hard line — do not weaken it.

## Crypto tools (tools/)
`tools/encrypt.c` and `tools/decrypt.c` are real, already-integrated (§11). They're Windows-authored but must be compiled fresh for Linux inside the Docker image (`gcc` + `libc6-dev`, output binaries without the `.exe` extension) — this is already wired into the Dockerfile as of Step 3. Don't reintroduce `.exe` references or assume a pre-built binary works in the container.

## Schema changes before Alembic (Step 7)
Alembic isn't introduced until §9 Step 7. Any new/changed column before then requires `docker-compose down -v` before rebuilding, which wipes dev data — state this explicitly in your summary whenever it applies, don't do it silently.

## Definition of Done means actually running it
"Tests pass" always means you ran them via `docker-compose exec api pytest -v tests/` and are quoting real output — never a claim without the corresponding tool call shown.