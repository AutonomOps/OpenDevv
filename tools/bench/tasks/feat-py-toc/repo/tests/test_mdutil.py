# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import unittest

from mdutil import headings, title


class HeadingsTest(unittest.TestCase):
    def test_levels_and_text(self):
        doc = "# Guide\nSome text.\n## Install\n### On macOS\nmore\n"
        self.assertEqual(headings(doc), [(1, "Guide"), (2, "Install"), (3, "On macOS")])

    def test_closing_hashes_and_spacing(self):
        self.assertEqual(headings("## Title ##\n#   Spaced   "), [(2, "Title"), (1, "Spaced")])
        self.assertEqual(headings("# C#"), [(1, "C#")])

    def test_not_headings(self):
        self.assertEqual(headings("#hashtag\n####### seven\ntext # not\n"), [])

    def test_title(self):
        self.assertEqual(title("## Intro\n# Main\n# Second"), "Main")
        self.assertIsNone(title("no heading"))


if __name__ == "__main__":
    unittest.main()
