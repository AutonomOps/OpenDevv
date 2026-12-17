# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import os
import unittest
import warnings

import geo
import routes

LONDON = (51.5074, -0.1278)
PARIS = (48.8566, 2.3522)
BRUSSELS = (50.8503, 4.3517)
NEW_YORK = (40.7128, -74.0060)
TOKYO = (35.6762, 139.6503)


def deprecations(caught):
    return [w for w in caught if issubclass(w.category, DeprecationWarning)]


class HaversineTest(unittest.TestCase):
    def test_haversine_km_keeps_the_distances(self):
        cases = [
            (LONDON, PARIS, 343.55606034104153),
            (PARIS, BRUSSELS, 263.97541640803456),
            (LONDON, NEW_YORK, 5570.222179737958),
            (NEW_YORK, TOKYO, 10851.732848762309),
            ((0.0, 0.0), (0.0, 180.0), 20015.086796020572),
        ]
        for a, b, km in cases:
            with self.subTest(a=a, b=b):
                self.assertAlmostEqual(geo.haversine_km(a, b), km, places=6)
        self.assertEqual(geo.haversine_km(PARIS, PARIS), 0.0)


class DeprecatedAliasTest(unittest.TestCase):
    def test_dist_returns_the_same_value_and_warns(self):
        with warnings.catch_warnings(record=True) as caught:
            warnings.simplefilter("always")
            km = geo.dist(LONDON, NEW_YORK)
        self.assertEqual(km, geo.haversine_km(LONDON, NEW_YORK))
        found = deprecations(caught)
        self.assertEqual(len(found), 1)
        self.assertIn("haversine_km", str(found[0].message))

    def test_warning_points_at_the_caller(self):
        with warnings.catch_warnings(record=True) as caught:
            warnings.simplefilter("always")
            geo.dist(PARIS, BRUSSELS)
        found = deprecations(caught)
        self.assertEqual(len(found), 1)
        self.assertEqual(os.path.basename(found[0].filename), os.path.basename(__file__))


class CallersTest(unittest.TestCase):
    def test_callers_use_the_new_name(self):
        self.assertTrue(callable(geo.haversine_km))
        with warnings.catch_warnings(record=True) as caught:
            warnings.simplefilter("always")
            self.assertTrue(geo.within(LONDON, PARIS, 350))
            self.assertFalse(geo.within(LONDON, PARIS, 300))
            self.assertAlmostEqual(routes.route_length([LONDON, PARIS, BRUSSELS]), 607.5314767490761, places=6)
            self.assertEqual(routes.route_length([TOKYO]), 0)
            self.assertEqual(routes.nearest(BRUSSELS, [NEW_YORK, LONDON, PARIS]), PARIS)
            self.assertEqual(routes.legs([LONDON, PARIS, BRUSSELS]), [(LONDON, PARIS, 343.6), (PARIS, BRUSSELS, 264.0)])
        self.assertEqual(deprecations(caught), [])
        with self.assertRaisesRegex(ValueError, "no candidates"):
            routes.nearest(BRUSSELS, [])


if __name__ == "__main__":
    unittest.main()
