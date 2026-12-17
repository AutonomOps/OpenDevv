# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import unittest

from inventory import Inventory


class HiddenInventoryTest(unittest.TestCase):
    def setUp(self):
        self.inv = Inventory()
        self.inv.add("apple", 5)
        self.inv.add("pear", 3)

    def test_removing_too_much_raises_and_keeps_stock(self):
        with self.assertRaises(ValueError):
            self.inv.remove("apple", 6)
        self.assertEqual(self.inv.quantity("apple"), 5)

    def test_removing_an_unknown_sku_raises_and_adds_nothing(self):
        with self.assertRaises(ValueError):
            self.inv.remove("plum", 1)
        self.assertEqual(self.inv.quantity("plum"), 0)
        self.assertEqual(self.inv.skus(), ["apple", "pear"])
        self.assertNotIn("plum", self.inv.low_stock(10))

    def test_removing_everything_leaves_zero(self):
        self.inv.remove("pear", 3)
        self.assertEqual(self.inv.quantity("pear"), 0)
        self.assertEqual(self.inv.low_stock(0), ["pear"])

    def test_low_stock_includes_the_threshold(self):
        self.assertEqual(self.inv.low_stock(3), ["pear"])
        self.assertEqual(self.inv.low_stock(5), ["pear", "apple"])

    def test_low_stock_orders_by_quantity_then_sku(self):
        self.inv.add("fig", 3)
        self.inv.add("date", 1)
        self.assertEqual(self.inv.low_stock(3), ["date", "fig", "pear"])

    def test_invalid_quantities_still_raise(self):
        with self.assertRaises(ValueError):
            self.inv.remove("apple", 0)
        self.assertEqual(self.inv.quantity("apple"), 5)


if __name__ == "__main__":
    unittest.main()
