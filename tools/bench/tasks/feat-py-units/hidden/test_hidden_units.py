# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import unittest

from units import category, convert, units


class HiddenTemperatureTest(unittest.TestCase):
    def test_celsius_and_fahrenheit(self):
        self.assertAlmostEqual(convert(100, "c", "f"), 212.0)
        self.assertAlmostEqual(convert(32, "f", "c"), 0.0)
        self.assertAlmostEqual(convert(-40, "c", "f"), -40.0)
        self.assertAlmostEqual(convert(98.6, "f", "c"), 37.0)

    def test_kelvin(self):
        self.assertAlmostEqual(convert(0, "c", "k"), 273.15)
        self.assertAlmostEqual(convert(0, "k", "c"), -273.15)
        self.assertAlmostEqual(convert(300, "k", "f"), 80.33)
        self.assertAlmostEqual(convert(212, "f", "k"), 373.15)

    def test_same_unit(self):
        self.assertAlmostEqual(convert(25, "c", "c"), 25.0)
        self.assertAlmostEqual(convert(-3.5, "f", "f"), -3.5)
        self.assertAlmostEqual(convert(10, "k", "k"), 10.0)

    def test_absolute_zero(self):
        self.assertAlmostEqual(convert(-273.15, "c", "k"), 0.0)
        with self.assertRaises(ValueError):
            convert(-1, "k", "c")
        with self.assertRaises(ValueError):
            convert(-300, "c", "f")
        with self.assertRaises(ValueError):
            convert(-500, "f", "k")

    def test_temperatures_must_be_numbers(self):
        for bad in ("20", None, False):
            with self.assertRaises(TypeError):
                convert(bad, "c", "f")


class HiddenCategoryTest(unittest.TestCase):
    def test_category(self):
        self.assertEqual(category("km"), "length")
        self.assertEqual(category("in"), "length")
        self.assertEqual(category("lb"), "mass")
        self.assertEqual(category("g"), "mass")
        self.assertEqual(category("c"), "temperature")
        self.assertEqual(category("k"), "temperature")
        with self.assertRaises(ValueError):
            category("parsec")

    def test_conversions_across_categories_fail(self):
        for from_unit, to_unit in (("m", "kg"), ("kg", "mi"), ("c", "m"), ("lb", "f"), ("k", "km")):
            with self.assertRaises(ValueError, msg=f"{from_unit} -> {to_unit}"):
                convert(1, from_unit, to_unit)

    def test_unknown_units_still_fail(self):
        with self.assertRaises(ValueError):
            convert(1, "c", "rankine")
        with self.assertRaises(ValueError):
            convert(1, "parsec", "m")

    def test_units_include_temperatures(self):
        names = units()
        self.assertEqual(names, sorted(names))
        self.assertTrue({"c", "f", "k", "m", "kg"} <= set(names))
        self.assertEqual(len(names), 17)

    def test_lengths_and_masses_unchanged(self):
        self.assertEqual(convert(1, "km", "m"), 1000.0)
        self.assertAlmostEqual(convert(1, "lb", "oz"), 16.0)
        self.assertAlmostEqual(convert(5280, "ft", "mi"), 1.0)


if __name__ == "__main__":
    unittest.main()
