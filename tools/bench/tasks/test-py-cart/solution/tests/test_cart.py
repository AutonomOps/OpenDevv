# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import unittest
from decimal import Decimal

from cart import Cart


def cart_with(*items):
    cart = Cart()
    for sku, price, qty in items:
        cart.add(sku, price, qty)
    return cart


class AddTest(unittest.TestCase):
    def test_add_accepts_decimal_and_str_prices(self):
        cart = Cart()
        cart.add("pen", Decimal("1.50"), 2)
        cart.add("pad", "3.25")
        self.assertEqual(cart.lines(), [("pen", Decimal("1.50"), 2), ("pad", Decimal("3.25"), 1)])

    def test_add_rejects_other_price_types(self):
        for price in [1.5, 2, None]:
            with self.subTest(price=price):
                with self.assertRaises(TypeError):
                    Cart().add("pen", price)

    def test_add_rejects_negative_prices(self):
        with self.assertRaises(ValueError):
            Cart().add("pen", "-0.01")
        self.assertEqual(cart_with(("gift", "0", 1)).total(), Decimal("0.00"))

    def test_add_rejects_bad_quantities(self):
        for qty in [0, -1, 1.5, "2"]:
            with self.subTest(qty=qty):
                with self.assertRaises(ValueError):
                    Cart().add("pen", "1.50", qty)

    def test_adding_a_sku_again_adds_to_its_quantity(self):
        cart = cart_with(("pen", "1.50", 2), ("pad", "3.25", 1))
        cart.add("pen", "1.50", 3)
        self.assertEqual(cart.lines(), [("pen", Decimal("1.50"), 5), ("pad", Decimal("3.25"), 1)])

    def test_adding_a_sku_again_at_another_price_raises(self):
        cart = cart_with(("pen", "1.50", 2))
        with self.assertRaises(ValueError):
            cart.add("pen", "1.75")
        self.assertEqual(cart.lines(), [("pen", Decimal("1.50"), 2)])


class RemoveTest(unittest.TestCase):
    def test_remove_some_units(self):
        cart = cart_with(("pen", "1.50", 5))
        cart.remove("pen", 2)
        self.assertEqual(cart.lines(), [("pen", Decimal("1.50"), 3)])

    def test_remove_the_whole_line(self):
        cart = cart_with(("pen", "1.50", 5), ("pad", "3.25", 1))
        cart.remove("pen")
        self.assertEqual(cart.lines(), [("pad", Decimal("3.25"), 1)])

    def test_removing_the_last_unit_removes_the_line(self):
        cart = cart_with(("pen", "1.50", 2))
        cart.remove("pen", 2)
        self.assertEqual(cart.lines(), [])
        with self.assertRaises(KeyError):
            cart.remove("pen")

    def test_removing_an_unknown_sku_raises_key_error(self):
        with self.assertRaises(KeyError):
            Cart().remove("pen")

    def test_removing_a_bad_quantity_raises_value_error(self):
        cart = cart_with(("pen", "1.50", 2))
        for qty in [0, 3, -1]:
            with self.subTest(qty=qty):
                with self.assertRaises(ValueError):
                    cart.remove("pen", qty)
        self.assertEqual(cart.lines(), [("pen", Decimal("1.50"), 2)])


class DiscountTest(unittest.TestCase):
    def test_each_code_takes_its_percentage_off(self):
        expected = {"SAVE10": Decimal("90.00"), "SPRING25": Decimal("75.00"), "HALF": Decimal("50.00")}
        for code, total in expected.items():
            with self.subTest(code=code):
                cart = cart_with(("lamp", "80.00", 1), ("bulb", "5.00", 4))
                cart.apply_code(code)
                self.assertEqual(cart.subtotal(), Decimal("100.00"))
                self.assertEqual(cart.total(), total)

    def test_codes_are_case_insensitive(self):
        cart = cart_with(("lamp", "80.00", 1))
        cart.apply_code("save10")
        self.assertEqual(cart.total(), Decimal("72.00"))

    def test_an_unknown_code_raises_and_changes_nothing(self):
        cart = cart_with(("lamp", "80.00", 1))
        with self.assertRaises(ValueError):
            cart.apply_code("SAVE99")
        self.assertEqual(cart.total(), Decimal("80.00"))

    def test_a_new_code_replaces_the_previous_one(self):
        cart = cart_with(("lamp", "80.00", 1))
        cart.apply_code("HALF")
        cart.apply_code("SAVE10")
        self.assertEqual(cart.total(), Decimal("72.00"))


class TotalTest(unittest.TestCase):
    def test_total_rounds_halves_up(self):
        for price, total in [("0.05", "0.05"), ("0.25", "0.23"), ("1.05", "0.95")]:
            with self.subTest(price=price):
                cart = cart_with(("sticker", price, 1))
                cart.apply_code("SAVE10")
                self.assertEqual(cart.total(), Decimal(total))

    def test_total_has_two_decimal_places(self):
        self.assertEqual(str(cart_with(("pen", "1.5", 2)).total()), "3.00")
        self.assertEqual(str(Cart().total()), "0.00")

    def test_subtotal_ignores_the_discount(self):
        cart = cart_with(("pen", "1.50", 3), ("pad", "3.25", 2))
        cart.apply_code("SPRING25")
        self.assertEqual(cart.subtotal(), Decimal("11.00"))
        self.assertEqual(cart.total(), Decimal("8.25"))


if __name__ == "__main__":
    unittest.main()
