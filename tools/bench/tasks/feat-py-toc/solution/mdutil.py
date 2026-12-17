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


def _outside_fences(markdown):
    """The lines of markdown that are not inside a ``` or ~~~ fenced code block."""
    fence = None
    for line in markdown.splitlines():
        marker = line.lstrip()[:3]
        if fence is None and marker in ("```", "~~~"):
            fence = marker
        elif fence is not None:
            if marker == fence:
                fence = None
        else:
            yield line


def _anchor(text):
    """GitHub's anchor: lower case, only letters, digits, "_", "-" and spaces, then spaces become "-"."""
    return re.sub(r"[^\w\- ]", "", text.lower()).replace(" ", "-")


def toc(markdown, max_depth=3):
    """A Markdown list linking to every heading up to max_depth, with GitHub anchors (duplicates get -1, -2, ...)."""
    if not isinstance(max_depth, int) or isinstance(max_depth, bool) or not 1 <= max_depth <= 6:
        raise ValueError("max_depth must be an int from 1 to 6")
    seen = {}
    entries = []
    for level, text in headings("\n".join(_outside_fences(markdown))):
        anchor = _anchor(text)
        count = seen.get(anchor, 0)
        seen[anchor] = count + 1
        if count:
            anchor = f"{anchor}-{count}"
        if level <= max_depth:
            entries.append((level, text, anchor))
    if not entries:
        return ""
    top = min(level for level, _, _ in entries)
    return "\n".join(f"{'  ' * (level - top)}- [{text}](#{anchor})" for level, text, anchor in entries)
