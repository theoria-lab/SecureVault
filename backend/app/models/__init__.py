"""SQLAlchemy ORM models, one file per table.

Importing every model here guarantees each table is registered on
``Base.metadata`` before ``create_all`` runs (see app/main.py:init_db).
"""

from app.models import admin_action_log, audit_log, decrypt_token, encrypted_file, license_key, transaction, user  # noqa: F401
