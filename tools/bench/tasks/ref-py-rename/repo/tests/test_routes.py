# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import unittest

from routes import legs, nearest, route_length

LONDON = (51.5074, -0.1278)
PARIS = (48.8566, 2.3522)
BRUSSELS = (50.8503, 4.3517)


class RoutesTest(unittest.TestCase):
    def test_route_length_adds_the_legs(self):
        self.assertAlmostEqual(route_length([LONDON, PARIS, BRUSSELS]), 343.56 + 264.0, delta=1.0)
        self.assertEqual(route_length([LONDON]), 0)

    def test_nearest(self):
        self.assertEqual(nearest(BRUSSELS, [LONDON, PARIS]), PARIS)
        with self.assertRaises(ValueError):
            nearest(BRUSSELS, [])

    def test_legs(self):
        self.assertEqual([km for _, _, km in legs([LONDON, PARIS, BRUSSELS])], [343.6, 264.0])


if __name__ == "__main__":
    unittest.main()
