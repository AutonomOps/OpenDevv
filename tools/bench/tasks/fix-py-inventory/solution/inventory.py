# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
"""Stock levels for the warehouse tool."""


class Inventory:
    """Quantities per SKU. Quantities are whole numbers and never negative."""

    def __init__(self):
        self._stock = {}

    def add(self, sku, qty):
        """Adds qty units of sku. qty must be a positive integer."""
        _check_quantity(qty)
        self._stock[sku] = self._stock.get(sku, 0) + qty

    def remove(self, sku, qty):
        """Removes qty units of sku. qty must be a positive integer."""
        _check_quantity(qty)
        have = self._stock.get(sku, 0)
        if sku not in self._stock or qty > have:
            raise ValueError(f"cannot remove {qty} of {sku!r}: only {have} in stock")
        self._stock[sku] = have - qty

    def quantity(self, sku):
        """Units of sku in stock; 0 for an unknown SKU."""
        return self._stock.get(sku, 0)

    def skus(self):
        """Every SKU the inventory knows, sorted."""
        return sorted(self._stock)

    def low_stock(self, threshold):
        """SKUs whose quantity is at or below threshold, sorted by quantity and then by SKU."""
        low = [sku for sku, qty in self._stock.items() if qty <= threshold]
        return sorted(low, key=lambda sku: (self._stock[sku], sku))


def _check_quantity(qty):
    if not isinstance(qty, int) or isinstance(qty, bool) or qty <= 0:
        raise ValueError("quantity must be a positive integer")
