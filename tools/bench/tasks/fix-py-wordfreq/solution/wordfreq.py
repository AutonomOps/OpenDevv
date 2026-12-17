# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
"""Word frequencies for the newsletter's "most used words" box."""

import re
from collections import Counter

_WORD = re.compile(r"[^\W_]+(?:'[^\W_]+)*")


def words(text):
    """The words of text, lower-cased.

    A word is a run of letters and digits that may contain apostrophes between them (don't, it's, 2024's).
    Everything else, including punctuation, dashes and underscores, separates words.
    """
    return _WORD.findall(text.lower())


def count_words(text):
    """A Counter of the words in text."""
    return Counter(words(text))


def top_words(text, n=10):
    """The n most frequent words as (word, count) pairs: highest count first, ties in alphabetical order."""
    counts = count_words(text)
    return sorted(counts.items(), key=lambda item: (-item[1], item[0]))[:n]


def reading_minutes(text, words_per_minute=200):
    """Whole minutes needed to read text, at least 1 for any text with words."""
    count = len(words(text))
    if count == 0:
        return 0
    return max(1, round(count / words_per_minute))
