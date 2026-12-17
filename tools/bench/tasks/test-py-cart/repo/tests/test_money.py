# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import unittest
from decimal import Decimal

from money import format_money


class MoneyTest(unittest.TestCase):
    def test_formats_with_separators(self):
        self.assertEqual(format_money(Decimal("1234.5")), "$1,234.50")
        self.assertEqual(format_money(Decimal("0.005")), "$0.01")

    def test_negative_amounts_and_other_symbols(self):
        self.assertEqual(format_money(Decimal("-12"), symbol="EUR "), "-EUR 12.00")


if __name__ == "__main__":
    unittest.main()
