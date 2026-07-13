Implement Step 1 from IMPLEMENTATION_PLAN.md §9 only — nothing beyond it. Read IMPLEMENTATION_PLAN.md, README.md, SECURITY.md, and openapi.yaml fully before writing anything.

Scope: skeleton + auth, per the directory structure in §3.
- core/config.py (pydantic-settings, .env driven)
- core/database.py (sync SQLAlchemy engine, SessionLocal, get_db dependency)
- models/user.py (§4 users table exactly: id UUID PK, email unique, password_hash bcrypt, role enum(buyer/seller/admin), keys_remaining, is_active, created_at)
- core/security.py (bcrypt via passlib, JWT encode/decode, 30min access token, JWT_SECRET_KEY distinct from SECRET_KEY per §2)
- routes/auth.py (register, login, refresh — refresh token as httpOnly cookie per §7)
- core/deps.py (get_current_user only for now)
- docker-compose.yml (api + postgres, zero manual steps to run)
- requirements.txt, .env.example (variable names only, no real secrets)
- tests/test_auth.py

Hard rules, follow exactly, do not improvise:
- Sync SQLAlchemy throughout. No async def routes, no async DB calls anywhere. See §2.
- bcrypt cost factor 12+.
- Rate-limit /auth/login: 5 attempts per IP per 15 min (in-memory sliding window is fine for v1).
- No code path anywhere that can set role="admin" from a public request — admin users are seeded manually via a separate script, never via any route.
- Match openapi.yaml's /auth/* request and response shapes exactly.

Where this spec already made a decision, use it exactly as written, even if you'd choose differently. Where something isn't specified, stop and ask me before writing code — do not silently pick a convention.

Definition of done (§9 Step 1): a fresh docker-compose up with zero manual DB steps lets me register, log in, and hit one authenticated dummy route with a valid token. A wrong password and an expired token are both correctly rejected, and test_auth.py proves it — actually run the tests inside the running docker container using docker-compose exec, do not just run pytest locally on the host, and don't just claim they'd pass.
Do not start Step 2 or anything from §11/§13 in this pass. Stop after Step 1 and summarize what you built plus any open questions.