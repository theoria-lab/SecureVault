Implement the §13.4 admin-hardening pass — deferred items from Step 4 (TOTP, shorter admin sessions, stricter rate limiting, IP allowlist, admin action logging). Steps 1-4 verified (52/52). Do not start Step 5 or anything else. Do not modify seller.py, license.py, key_service.py, or existing tests (add new ones instead).

1. TOTP for admins: add nullable `totp_secret` to users; add pyotp; extend /auth/login with optional totp_code; if role==admin, require valid TOTP after password check, else 401 (same generic message, don't leak which factor failed). seed_dev_data.py generates the admin's TOTP secret + prints the provisioning URI — the only place a secret is ever created, no route does.

2. Shorter admin sessions: admin access tokens get a shorter TTL (name the constant in config.py, e.g. 15 min) and NO refresh cookie at all — forces full relogin (password+TOTP) instead of silent refresh.

3. Stricter admin rate limit: 3 attempts/15min/IP for admin-account logins specifically (vs existing 5 for everyone else), reusing the existing rate_limit module pattern.

4. IP allowlist for /admin/*: env var ADMIN_IP_ALLOWLIST (comma-separated IPs/CIDRs), empty/unset = disabled (no restriction) — this is a defense-in-depth app-level check, not a substitute for infra-level gating (note this in your summary per SECURITY.md).

5. Admin action logging: new admin_action_logs table (id, admin_user_id FK, action, target nullable, ip_address INET, created_at), append-only. Add record_admin_action() helper; call it on successful admin login and on every /admin/disputes/{key_string} call (target=key_string).

Tests: admin login without/wrong/correct totp_code (401/401/200); admin token TTL is the shorter value; admin login sets no refresh cookie; non-admin login unaffected (regression, still gets cookie); 3 failed admin logins then 4th →429 even with correct creds; non-admin unaffected by this stricter limit; dispute lookup + admin login each write exactly one admin_action_logs row; allowlist unset = no-op (existing tests still pass).

Schema changed (new column + table) — down -v then rebuild, state the dev-data wipe. Run the new test files then the full suite.

Definition of done: all 5 items implemented + tested, full suite green, no regressions to the 52. Summarize judgment calls (exact TTL/rate-limit numbers chosen, CIDR handling if any) and open questions.