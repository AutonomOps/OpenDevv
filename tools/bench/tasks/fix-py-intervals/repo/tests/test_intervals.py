# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import unittest

from intervals import free_slots, merge_intervals, total_length


class IntervalsTest(unittest.TestCase):
    def test_merges_sorted_overlapping_intervals(self):
        self.assertEqual(merge_intervals([(1, 4), (2, 6), (8, 9)]), [(1, 6), (8, 9)])

    def test_empty_input(self):
        self.assertEqual(merge_intervals([]), [])
        self.assertEqual(total_length([]), 0)

    def test_rejects_backwards_intervals(self):
        with self.assertRaises(ValueError):
            merge_intervals([(5, 4)])

    def test_total_length(self):
        self.assertEqual(total_length([(1, 3), (5, 6)]), 3)

    def test_free_slots(self):
        self.assertEqual(free_slots([(10, 11), (13, 14)], 9, 17), [(9, 10), (11, 13), (14, 17)])
        self.assertEqual(free_slots([], 9, 17), [(9, 17)])


if __name__ == "__main__":
    unittest.main()
