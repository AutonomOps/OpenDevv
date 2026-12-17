# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import unittest

from usernames import normalize_username


class UsernamesTest(unittest.TestCase):
    def test_trims_and_lower_cases(self):
        self.assertEqual(normalize_username("  Grace_H "), "grace_h")

    def test_rejects_bad_names(self):
        for name in ["ab", "1abc", "has space", "x" * 21]:
            with self.subTest(name=name):
                with self.assertRaises(ValueError):
                    normalize_username(name)


if __name__ == "__main__":
    unittest.main()
