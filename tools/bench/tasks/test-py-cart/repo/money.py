# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
"""How the shop shows amounts of money."""

from decimal import ROUND_HALF_UP, Decimal


def format_money(amount, symbol="$"):
    """Formats a Decimal as "$1,234.50": two decimals, comma thousands separators and a leading minus sign."""
    cents = amount.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    sign = "-" if cents < 0 else ""
    return f"{sign}{symbol}{abs(cents):,.2f}"
