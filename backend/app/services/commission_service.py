"""Commission calculation + persistence.

The platform takes a commission on each marketplace sale. The bracket table is
admin-editable (see the /admin/commission-rates endpoints) and persisted to a
JSON file. For any given sale price we resolve the matching bracket, compute the
commission amount, and record it on the transaction so it can be audited later.
"""

from __future__ import annotations

import json
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path

from app.core.config import settings

_COMMISSION_FILE = Path(settings.STORAGE_LOCAL_DIR).parent / "commission_rates.json"

# Default brackets (percent). Chosen so every tier clears the ~2.4% payment-gateway
# fee with margin. Admin-editable at runtime via /admin/commission-rates.
DEFAULT_BRACKETS: list[dict] = [
    {"min": 0, "max": 500, "rate": 10},
    {"min": 500, "max": 2000, "rate": 15},
    {"min": 2000, "max": 999999, "rate": 20},
]


def load_brackets() -> list[dict]:
    try:
        if _COMMISSION_FILE.exists():
            data = json.loads(_COMMISSION_FILE.read_text())
            if isinstance(data, list) and data:
                return data
    except Exception:  # pragma: no cover - fall back to defaults on any read error
        pass
    return DEFAULT_BRACKETS


def save_brackets(brackets: list[dict]) -> None:
    _COMMISSION_FILE.parent.mkdir(parents=True, exist_ok=True)
    _COMMISSION_FILE.write_text(json.dumps(brackets))


def rate_for_price(price) -> Decimal:
    """Percent rate for a sale price, from the matching bracket."""
    p = float(price)
    brackets = load_brackets()
    for b in brackets:
        if p >= float(b["min"]) and p < float(b["max"]):
            return Decimal(str(b["rate"]))
    # Above the top bracket's ceiling: use the highest defined rate.
    return Decimal(str(brackets[-1]["rate"])) if brackets else Decimal("0")


def compute_commission(price) -> tuple[Decimal, Decimal]:
    """Return (rate_percent, commission_amount) for a sale price, 2dp."""
    price_d = Decimal(str(price))
    rate = rate_for_price(price)
    amount = (price_d * rate / Decimal("100")).quantize(
        Decimal("0.01"), rounding=ROUND_HALF_UP
    )
    return rate, amount
