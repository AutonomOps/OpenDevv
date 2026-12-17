# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import unittest

from intervals import free_slots, merge_intervals, total_length


class HiddenIntervalsTest(unittest.TestCase):
    def test_touching_intervals_merge(self):
        self.assertEqual(merge_intervals([(1, 3), (3, 5)]), [(1, 5)])
        self.assertEqual(merge_intervals([(0.5, 1.5), (1.5, 2.0)]), [(0.5, 2.0)])

    def test_unsorted_input(self):
        self.assertEqual(merge_intervals([(8, 9), (1, 4), (2, 6)]), [(1, 6), (8, 9)])
        self.assertEqual(merge_intervals([(5, 7), (1, 3), (3, 5)]), [(1, 7)])
        self.assertEqual(merge_intervals([(20, 30), (1, 2), (10, 12)]), [(1, 2), (10, 12), (20, 30)])

    def test_contained_and_zero_length_intervals(self):
        self.assertEqual(merge_intervals([(2, 3), (1, 10)]), [(1, 10)])
        self.assertEqual(merge_intervals([(2, 4), (2, 2)]), [(2, 4)])
        self.assertEqual(merge_intervals([(1, 1)]), [(1, 1)])

    def test_lists_and_iterators_are_accepted(self):
        self.assertEqual(merge_intervals([[4, 5], [1, 2]]), [(1, 2), (4, 5)])
        self.assertEqual(merge_intervals(iter([(2, 3), (1, 2)])), [(1, 3)])
        self.assertEqual(merge_intervals((pair for pair in [(6, 8), (5, 6)])), [(5, 8)])

    def test_input_is_not_modified(self):
        data = [(3, 4), (1, 2), (2, 3)]
        merge_intervals(data)
        self.assertEqual(data, [(3, 4), (1, 2), (2, 3)])
        rows = [[4, 6], [1, 5]]
        merge_intervals(rows)
        self.assertEqual(rows, [[4, 6], [1, 5]])

    def test_backwards_intervals_raise_in_any_position(self):
        with self.assertRaises(ValueError):
            merge_intervals([(1, 2), (9, 3)])
        with self.assertRaises(ValueError):
            merge_intervals([(9, 3), (1, 2)])

    def test_total_length_counts_overlaps_once(self):
        self.assertEqual(total_length([(5, 8), (1, 6)]), 7)
        self.assertEqual(total_length([(3, 5), (1, 3)]), 4)

    def test_free_slots_with_unsorted_bookings(self):
        self.assertEqual(free_slots([(13, 14), (9, 10), (10, 11)], 9, 17), [(11, 13), (14, 17)])
        self.assertEqual(free_slots([(15, 18), (8, 10)], 9, 17), [(10, 15)])


if __name__ == "__main__":
    unittest.main()
