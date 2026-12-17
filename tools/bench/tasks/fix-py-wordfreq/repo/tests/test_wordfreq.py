# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import unittest

from wordfreq import count_words, reading_minutes, top_words, words


class WordFreqTest(unittest.TestCase):
    def test_splits_on_whitespace(self):
        self.assertEqual(words("one two\tthree\nfour"), ["one", "two", "three", "four"])

    def test_counts_words(self):
        self.assertEqual(count_words("a b a")["a"], 2)

    def test_top_word(self):
        self.assertEqual(top_words("x y x", 1), [("x", 2)])
        self.assertEqual(top_words("", 3), [])

    def test_reading_minutes(self):
        self.assertEqual(reading_minutes(""), 0)
        self.assertEqual(reading_minutes("word " * 10), 1)
        self.assertEqual(reading_minutes("word " * 1000), 5)


if __name__ == "__main__":
    unittest.main()
