# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
"""Username rules for new accounts."""

import re

PATTERN = re.compile(r"[a-z][a-z0-9_]{2,19}")


def normalize_username(name):
    """Trims and lower-cases name and returns it when it matches PATTERN; raises ValueError otherwise."""
    candidate = name.strip().lower()
    if not PATTERN.fullmatch(candidate):
        raise ValueError(f"invalid username {name!r}")
    return candidate
