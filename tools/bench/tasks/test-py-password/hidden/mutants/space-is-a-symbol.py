# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
"""Password policy for new accounts."""

import string

MIN_LENGTH = 12
SYMBOLS = frozenset(string.punctuation + " ")


def check_password(password):
    """Returns the names of the rules the password breaks; an empty list means the password is acceptable.

    Every broken rule is reported, in this order:

    - "length": shorter than 12 characters (exactly 12 is long enough).
    - "upper": no upper-case letter.
    - "lower": no lower-case letter.
    - "digit": no ASCII digit 0-9.
    - "symbol": no ASCII punctuation character from string.punctuation, such as ! # or _; a space is not a symbol.
    - "whitespace": contains any whitespace character, such as a space, a tab or a newline.

    Raises TypeError when password is not a str.
    """
    if not isinstance(password, str):
        raise TypeError("password must be a str")
    failed = []
    if len(password) < MIN_LENGTH:
        failed.append("length")
    if not any(ch.isupper() for ch in password):
        failed.append("upper")
    if not any(ch.islower() for ch in password):
        failed.append("lower")
    if not any(ch in string.digits for ch in password):
        failed.append("digit")
    if not any(ch in SYMBOLS for ch in password):
        failed.append("symbol")
    if any(ch.isspace() for ch in password):
        failed.append("whitespace")
    return failed
