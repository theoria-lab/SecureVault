"""add transactions.credits_granted (tiered key packs)

Revision ID: 0002_txn_credits_granted
Revises: 0001_baseline
Create Date: 2026-07-14

Adds a nullable ``credits_granted`` column to ``transactions``. It records how
many prepaid key credits a key-pack purchase should grant on payment capture, so
the webhook grants exactly the chosen pack's credits (independent of any later
catalog/price change). NULL for file purchases (which mint a license key
instead of topping up credits).
"""
from __future__ import annotations

from alembic import op
import sqlalchemy as sa

revision = "0002_txn_credits_granted"
down_revision = "0001_baseline"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "transactions",
        sa.Column("credits_granted", sa.Integer(), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("transactions", "credits_granted")
