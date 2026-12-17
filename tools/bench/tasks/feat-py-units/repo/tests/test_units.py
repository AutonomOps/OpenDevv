# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import unittest

from units import convert, units


class ConvertTest(unittest.TestCase):
    def test_lengths(self):
        self.assertEqual(convert(1, "km", "m"), 1000.0)
        self.assertAlmostEqual(convert(1, "mi", "km"), 1.609344)
        self.assertAlmostEqual(convert(12, "in", "ft"), 1.0)
        self.assertAlmostEqual(convert(3, "ft", "yd"), 1.0)

    def test_masses(self):
        self.assertAlmostEqual(convert(2500, "g", "kg"), 2.5)
        self.assertAlmostEqual(convert(1, "lb", "oz"), 16.0)
        self.assertAlmostEqual(convert(1, "t", "lb"), 2204.6226218, places=6)

    def test_unknown_units(self):
        with self.assertRaises(ValueError):
            convert(1, "parsec", "m")
        with self.assertRaises(ValueError):
            convert(1, "m", "furlong")

    def test_values_must_be_numbers(self):
        for bad in ("5", None, True):
            with self.assertRaises(TypeError):
                convert(bad, "m", "cm")

    def test_units_are_sorted(self):
        self.assertEqual(units(), sorted(units()))
        self.assertIn("km", units())
        self.assertIn("lb", units())


if __name__ == "__main__":
    unittest.main()
