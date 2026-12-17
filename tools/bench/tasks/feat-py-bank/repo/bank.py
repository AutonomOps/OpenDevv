# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
"""Member accounts. Every amount is a whole number of cents."""


class InsufficientFunds(Exception):
    """Raised when an account holds less than an operation needs."""


class Account:
    def __init__(self, owner, balance=0):
        if not isinstance(owner, str) or not owner:
            raise ValueError("owner must be a non-empty string")
        if not _is_cents(balance) or balance < 0:
            raise ValueError("opening balance must be a whole number of cents, at least 0")
        self.owner = owner
        self._balance = balance

    @property
    def balance(self):
        return self._balance

    def deposit(self, amount):
        _check_amount(amount)
        self._balance += amount

    def withdraw(self, amount):
        _check_amount(amount)
        if amount > self._balance:
            raise InsufficientFunds(f"{self.owner} has {self._balance} cents, needs {amount}")
        self._balance -= amount

    def __repr__(self):
        return f"Account({self.owner!r}, {self._balance})"


def _is_cents(value):
    return isinstance(value, int) and not isinstance(value, bool)


def _check_amount(amount):
    if not _is_cents(amount) or amount <= 0:
        raise ValueError("amount must be a positive whole number of cents")
