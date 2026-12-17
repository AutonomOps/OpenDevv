# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import unittest

from mdutil import toc

DOC = "# Guide\nintro text\n## Install\n## Use\n### Options\n#### Deep\n"


class HiddenTocTest(unittest.TestCase):
    def test_nested_list_to_the_default_depth(self):
        self.assertEqual(
            toc(DOC),
            "- [Guide](#guide)\n  - [Install](#install)\n  - [Use](#use)\n    - [Options](#options)",
        )

    def test_max_depth(self):
        self.assertEqual(toc(DOC, max_depth=2), "- [Guide](#guide)\n  - [Install](#install)\n  - [Use](#use)")
        self.assertTrue(toc(DOC, max_depth=4).endswith("\n      - [Deep](#deep)"))
        self.assertEqual(toc(DOC, max_depth=1), "- [Guide](#guide)")

    def test_anchor_rules(self):
        self.assertEqual(toc("## What's New in v2.0?"), "- [What's New in v2.0?](#whats-new-in-v20)")
        self.assertEqual(
            toc("## Install `pip` & snake_case-kebab"),
            "- [Install `pip` & snake_case-kebab](#install-pip--snake_case-kebab)",
        )
        self.assertEqual(toc("# Title ##"), "- [Title](#title)")

    def test_duplicate_anchors(self):
        self.assertEqual(
            toc("# A\n## Setup\n## Setup\n## Setup"),
            "- [A](#a)\n  - [Setup](#setup)\n  - [Setup](#setup-1)\n  - [Setup](#setup-2)",
        )

    def test_duplicates_count_deeper_headings(self):
        self.assertEqual(toc("## Notes\n#### Notes\n## Notes", max_depth=2), "- [Notes](#notes)\n- [Notes](#notes-2)")

    def test_code_fences_are_ignored(self):
        doc = "# Real\n```python\n# not a heading\n```\n## Also real\n~~~\n## hidden\n~~~\n### After"
        self.assertEqual(toc(doc), "- [Real](#real)\n  - [Also real](#also-real)\n    - [After](#after)")

    def test_a_fence_closes_only_with_its_own_marker(self):
        self.assertEqual(toc("~~~\n```\n# inside\n~~~\n# Outside"), "- [Outside](#outside)")
        self.assertEqual(toc("  ```\n# inside\n  ```\n# Outside"), "- [Outside](#outside)")

    def test_fenced_duplicates_do_not_count(self):
        self.assertEqual(toc("# X\n```\n# X\n```\n# X"), "- [X](#x)\n- [X](#x-1)")

    def test_indent_is_relative_to_the_top_level(self):
        self.assertEqual(
            toc("## Two\n### Three\n## Two again"),
            "- [Two](#two)\n  - [Three](#three)\n- [Two again](#two-again)",
        )
        self.assertEqual(toc("# A\n### C"), "- [A](#a)\n    - [C](#c)")

    def test_no_headings(self):
        self.assertEqual(toc(""), "")
        self.assertEqual(toc("just text\n```\n# code\n```"), "")

    def test_invalid_depth(self):
        for bad in (0, 7, 2.5, "3"):
            with self.assertRaises(ValueError):
                toc(DOC, max_depth=bad)


if __name__ == "__main__":
    unittest.main()
