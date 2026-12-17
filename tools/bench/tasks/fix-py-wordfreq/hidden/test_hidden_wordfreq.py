# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import unittest

from wordfreq import count_words, reading_minutes, top_words, words


class HiddenWordFreqTest(unittest.TestCase):
    def test_case_is_ignored(self):
        self.assertEqual(words("Hello, hello! HELLO?"), ["hello", "hello", "hello"])
        self.assertEqual(count_words("Hello, hello! HELLO?")["hello"], 3)

    def test_punctuation_separates_words(self):
        self.assertEqual(words("one,two;three...four!"), ["one", "two", "three", "four"])
        self.assertEqual(words("'Quoted' words -- and dashes"), ["quoted", "words", "and", "dashes"])
        self.assertEqual(words("snake_case and kebab-case"), ["snake", "case", "and", "kebab", "case"])
        self.assertEqual(words("(brackets) [and] {braces}"), ["brackets", "and", "braces"])

    def test_apostrophes_inside_words_are_kept(self):
        self.assertEqual(words("Don't stop: it's 2024's best."), ["don't", "stop", "it's", "2024's", "best"])

    def test_letters_beyond_ascii(self):
        self.assertEqual(top_words("Café café CAFÉ naïve", 5), [("café", 3), ("naïve", 1)])

    def test_ties_are_alphabetical(self):
        self.assertEqual(top_words("b a c b a c d", 3), [("a", 2), ("b", 2), ("c", 2)])
        self.assertEqual(
            top_words("The cat and the hat. The end!", 3),
            [("the", 3), ("and", 1), ("cat", 1)],
        )

    def test_highest_count_first(self):
        text = "zebra zebra zebra apple apple mango"
        self.assertEqual(top_words(text, 10), [("zebra", 3), ("apple", 2), ("mango", 1)])

    def test_limits(self):
        self.assertEqual(top_words("", 5), [])
        self.assertEqual(top_words("a b", 0), [])
        self.assertEqual(len(top_words("a b c d e f", 4)), 4)

    def test_reading_minutes_counts_real_words(self):
        self.assertEqual(reading_minutes("-- ... !!"), 0)


if __name__ == "__main__":
    unittest.main()
