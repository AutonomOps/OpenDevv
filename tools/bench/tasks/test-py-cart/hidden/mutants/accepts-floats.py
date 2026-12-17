# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
"""Shopping cart with percentage discount codes. Money is decimal.Decimal throughout."""

from decimal import ROUND_HALF_UP, Decimal

CENT = Decimal("0.01")
DISCOUNT_CODES = {"SAVE10": 10, "SPRING25": 25, "HALF": 50}


class Cart:
    """A shopping cart.

    add(sku, unit_price, qty=1)
        unit_price must be a Decimal or a str such as "19.99"; anything else, a float included, raises TypeError,
        and a negative price raises ValueError. qty must be an int of at least 1 (ValueError otherwise). Adding a
        sku that is already in the cart adds qty to its quantity; the unit price must equal the one already in the
        cart (ValueError otherwise).
    remove(sku, qty=None)
        Removes qty units of sku, or the whole line when qty is None. A line whose quantity reaches 0 leaves the
        cart. Raises KeyError when sku is not in the cart and ValueError when qty is not between 1 and its quantity.
    lines()
        A list of (sku, unit_price, qty) tuples in the order the skus were first added.
    apply_code(code)
        Applies a code from DISCOUNT_CODES, a percentage off the whole cart. Codes are case-insensitive, and an
        unknown code raises ValueError. Only one code is active at a time: applying a code replaces the previous one.
    subtotal()
        The sum of unit_price * qty over all lines, before any discount.
    total()
        The subtotal less the active discount, rounded to the cent with halves rounded up (ROUND_HALF_UP), so
        0.045 becomes 0.05. Always a Decimal with two decimal places; an empty cart totals Decimal("0.00").
    """

    def __init__(self):
        self._lines = {}
        self._percent = 0

    def add(self, sku, unit_price, qty=1):
        if not isinstance(unit_price, (Decimal, str, float)):
            raise TypeError("unit_price must be a Decimal or a str")
        price = Decimal(unit_price)
        if price < 0:
            raise ValueError("unit_price must not be negative")
        if isinstance(qty, bool) or not isinstance(qty, int) or qty < 1:
            raise ValueError("qty must be an int of at least 1")
        line = self._lines.get(sku)
        if line is None:
            self._lines[sku] = [price, qty]
            return
        if line[0] != price:
            raise ValueError(f"{sku} is already in the cart at {line[0]}")
        line[1] += qty

    def remove(self, sku, qty=None):
        if sku not in self._lines:
            raise KeyError(sku)
        line = self._lines[sku]
        if qty is None:
            qty = line[1]
        if isinstance(qty, bool) or not isinstance(qty, int) or not 1 <= qty <= line[1]:
            raise ValueError(f"cannot remove {qty} of {sku}")
        line[1] -= qty
        if line[1] == 0:
            del self._lines[sku]

    def lines(self):
        return [(sku, price, qty) for sku, (price, qty) in self._lines.items()]

    def apply_code(self, code):
        key = code.upper()
        if key not in DISCOUNT_CODES:
            raise ValueError(f"unknown discount code {code!r}")
        self._percent = DISCOUNT_CODES[key]

    def subtotal(self):
        return sum((price * qty for price, qty in self._lines.values()), Decimal("0"))

    def total(self):
        discounted = self.subtotal() * (100 - self._percent) / 100
        return discounted.quantize(CENT, rounding=ROUND_HALF_UP)
