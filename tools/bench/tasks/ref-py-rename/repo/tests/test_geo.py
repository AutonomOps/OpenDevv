# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import unittest

from geo import dist, within

LONDON = (51.5074, -0.1278)
PARIS = (48.8566, 2.3522)


class GeoTest(unittest.TestCase):
    def test_distance_between_capitals(self):
        self.assertAlmostEqual(dist(LONDON, PARIS), 343.56, places=1)

    def test_distance_to_itself_is_zero(self):
        self.assertEqual(dist(PARIS, PARIS), 0.0)

    def test_within(self):
        self.assertTrue(within(LONDON, PARIS, 350))
        self.assertFalse(within(LONDON, PARIS, 300))


if __name__ == "__main__":
    unittest.main()
