# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
"""Helpers for the handbook's Markdown pages."""
import re

_HEADING = re.compile(r"^(#{1,6})[ \t]+(.+?)[ \t]*$")
_CLOSING = re.compile(r"[ \t]+#+$")


def headings(markdown):
    """(level, text) for every ATX heading such as "## Title", in order.

    The heading marks must start the line and be followed by a space. A closing run of "#" ("## Title ##") is
    dropped from the text.
    """
    out = []
    for line in markdown.splitlines():
        match = _HEADING.match(line)
        if match:
            text = _CLOSING.sub("", match.group(2)).strip()
            if text:
                out.append((len(match.group(1)), text))
    return out


def title(markdown):
    """The text of the first level-1 heading, or None."""
    for level, text in headings(markdown):
        if level == 1:
            return text
    return None
