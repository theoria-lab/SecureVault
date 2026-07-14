"""add transactions.commission_amount + commission_rate (commission ledger)

Revision ID: 0003_txn_commission
Revises: 0002_txn_credits_granted
Create Date: 2026-07-15

Records the platform commission taken on each marketplace sale so it can be
audited. Both columns are nullable: key-pack purchases (file_id NULL) carry no
commission.
"""
from __future__ import annotations

from alembic import op
import sqlalchemy as sa

revision = "0003_txn_commission"
down_revision = "0002_txn_credits_granted"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("transactions", sa.Column("commission_amount", sa.Numeric(10, 2), nullable=True))
    op.add_column("transactions", sa.Column("commission_rate", sa.Numeric(5, 2), nullable=True))


def downgrade() -> None:
    op.drop_column("transactions", "commission_rate")
    op.drop_column("transactions", "commission_amount")
