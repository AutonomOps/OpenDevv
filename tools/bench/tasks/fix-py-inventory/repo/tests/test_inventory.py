# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import unittest

from inventory import Inventory


class InventoryTest(unittest.TestCase):
    def test_add_and_quantity(self):
        inv = Inventory()
        inv.add("apple", 5)
        inv.add("apple", 2)
        self.assertEqual(inv.quantity("apple"), 7)
        self.assertEqual(inv.quantity("pear"), 0)

    def test_quantities_must_be_positive_integers(self):
        inv = Inventory()
        for bad in (0, -1, 1.5, True):
            with self.assertRaises(ValueError):
                inv.add("apple", bad)

    def test_remove_part_of_the_stock(self):
        inv = Inventory()
        inv.add("apple", 5)
        inv.remove("apple", 3)
        self.assertEqual(inv.quantity("apple"), 2)

    def test_low_stock_below_threshold(self):
        inv = Inventory()
        inv.add("apple", 1)
        inv.add("pear", 10)
        self.assertEqual(inv.low_stock(5), ["apple"])


if __name__ == "__main__":
    unittest.main()
