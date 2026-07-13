"""baseline schema (Steps 1-6): 7 tables + 5 enums

Revision ID: 0001_baseline
Revises:
Create Date: 2026-07-04

Hand-authored to mirror the create_all() schema this replaces. ENUM types are
created explicitly in upgrade and dropped explicitly in downgrade (autogenerate
omits the enum DROP, leaving orphaned Postgres types).
"""
from __future__ import annotations

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0001_baseline"
down_revision = None
branch_labels = None
depends_on = None

user_role = postgresql.ENUM("buyer", "seller", "admin", name="user_role", create_type=False)
key_status = postgresql.ENUM("active", "exhausted", "revoked", name="key_status", create_type=False)
audit_action = postgresql.ENUM("verify_attempt", "decrypt_confirmed", name="audit_action", create_type=False)
audit_result = postgresql.ENUM("success", "invalid_key", "hwid_mismatch", "exhausted", "expired", "revoked", name="audit_result", create_type=False)
transaction_status = postgresql.ENUM("created", "paid", "failed", "refunded", name="transaction_status", create_type=False)

_ENUMS = (user_role, key_status, audit_action, audit_result, transaction_status)


def upgrade() -> None:
    bind = op.get_bind()
    for enum in _ENUMS:
        enum.create(bind, checkfirst=True)

    op.create_table(
        "users",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("email", sa.String(length=320), nullable=False),
        sa.Column("password_hash", sa.String(length=255), nullable=False),
        sa.Column("role", user_role, nullable=False),
        sa.Column("keys_remaining", sa.Integer(), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.Column("totp_secret", sa.String(length=64), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_users_email", "users", ["email"], unique=True)

    op.create_table(
        "encrypted_files",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("seller_id", sa.Uuid(), nullable=False),
        sa.Column("title", sa.String(), nullable=False),
        sa.Column("storage_key", sa.String(), nullable=False),
        sa.Column("file_hash_sha256", sa.String(), nullable=False),
        sa.Column("encryption_passkey", sa.String(), nullable=False),
        sa.Column("price", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column("default_uses_per_key", sa.SmallInteger(), nullable=False),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["seller_id"], ["users.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_encrypted_files_seller_id", "encrypted_files", ["seller_id"], unique=False)

    op.create_table(
        "license_keys",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("key_string", sa.String(length=48), nullable=False),
        sa.Column("file_id", sa.Uuid(), nullable=False),
        sa.Column("buyer_id", sa.Uuid(), nullable=False),
        sa.Column("hwid_hash", sa.String(), nullable=True),
        sa.Column("uses_remaining", sa.SmallInteger(), nullable=False),
        sa.Column("status", key_status, nullable=False),
        sa.Column("issued_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.Column("last_used_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["file_id"], ["encrypted_files.id"]),
        sa.ForeignKeyConstraint(["buyer_id"], ["users.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_license_keys_key_string", "license_keys", ["key_string"], unique=True)
    op.create_index("ix_license_keys_file_id", "license_keys", ["file_id"], unique=False)
    op.create_index("ix_license_keys_buyer_id", "license_keys", ["buyer_id"], unique=False)

    op.create_table(
        "decrypt_tokens",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("license_key_id", sa.Uuid(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("consumed", sa.Boolean(), nullable=False),
        sa.ForeignKeyConstraint(["license_key_id"], ["license_keys.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_decrypt_tokens_license_key_id", "decrypt_tokens", ["license_key_id"], unique=False)

    op.create_table(
        "audit_logs",
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column("license_key_id", sa.Uuid(), nullable=True),
        sa.Column("attempted_key_string", sa.String(), nullable=True),
        sa.Column("ip_address", postgresql.INET(), nullable=False),
        sa.Column("hwid_hash", sa.String(), nullable=True),
        sa.Column("action", audit_action, nullable=False),
        sa.Column("result", audit_result, nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["license_key_id"], ["license_keys.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_audit_logs_license_key_id", "audit_logs", ["license_key_id"], unique=False)

    op.create_table(
        "admin_action_logs",
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column("admin_user_id", sa.Uuid(), nullable=True),
        sa.Column("action", sa.String(), nullable=False),
        sa.Column("target", sa.String(), nullable=True),
        sa.Column("ip_address", postgresql.INET(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["admin_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_admin_action_logs_admin_user_id", "admin_action_logs", ["admin_user_id"], unique=False)

    op.create_table(
        "transactions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("buyer_id", sa.Uuid(), nullable=False),
        sa.Column("file_id", sa.Uuid(), nullable=True),
        sa.Column("license_key_id", sa.Uuid(), nullable=True),
        sa.Column("razorpay_order_id", sa.String(), nullable=False),
        sa.Column("razorpay_payment_id", sa.String(), nullable=True),
        sa.Column("amount", sa.Numeric(precision=10, scale=2), nullable=False),
        sa.Column("status", transaction_status, nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(["buyer_id"], ["users.id"]),
        sa.ForeignKeyConstraint(["file_id"], ["encrypted_files.id"]),
        sa.ForeignKeyConstraint(["license_key_id"], ["license_keys.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_transactions_razorpay_order_id", "transactions", ["razorpay_order_id"], unique=True)
    op.create_index("ix_transactions_buyer_id", "transactions", ["buyer_id"], unique=False)
    op.create_index("ix_transactions_file_id", "transactions", ["file_id"], unique=False)
    op.create_index("ix_transactions_license_key_id", "transactions", ["license_key_id"], unique=False)


def downgrade() -> None:
    # Reverse dependency order; drop_table also drops that table's indexes.
    op.drop_table("transactions")
    op.drop_table("admin_action_logs")
    op.drop_table("audit_logs")
    op.drop_table("decrypt_tokens")
    op.drop_table("license_keys")
    op.drop_table("encrypted_files")
    op.drop_table("users")
    # Explicitly drop ENUM types so downgrade leaves NO orphaned Postgres types.
    bind = op.get_bind()
    for enum in reversed(_ENUMS):
        enum.drop(bind, checkfirst=True)
