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
        self._entries = []

    @property
    def balance(self):
        return self._balance

    def deposit(self, amount):
        _check_amount(amount)
        self._apply("deposit", amount, amount)

    def withdraw(self, amount):
        _check_amount(amount)
        self._ensure(amount)
        self._apply("withdrawal", amount, -amount)

    def transfer(self, to, amount):
        """Moves amount cents to the Account `to`. Nothing changes when it fails."""
        if not isinstance(to, Account) or to is self:
            raise ValueError("transfer needs another account")
        _check_amount(amount)
        self._ensure(amount)
        self._apply("transfer_out", amount, -amount, counterparty=to.owner)
        to._apply("transfer_in", amount, amount, counterparty=self.owner)

    def statement(self):
        """Successful transactions, oldest first, with the balance after each one."""
        return [dict(entry) for entry in self._entries]

    def _ensure(self, amount):
        if amount > self._balance:
            raise InsufficientFunds(f"{self.owner} has {self._balance} cents, needs {amount}")

    def _apply(self, kind, amount, change, counterparty=None):
        self._balance += change
        entry = {"kind": kind, "amount": amount, "balance": self._balance}
        if counterparty is not None:
            entry["counterparty"] = counterparty
        self._entries.append(entry)

    def __repr__(self):
        return f"Account({self.owner!r}, {self._balance})"


def _is_cents(value):
    return isinstance(value, int) and not isinstance(value, bool)


def _check_amount(amount):
    if not _is_cents(amount) or amount <= 0:
        raise ValueError("amount must be a positive whole number of cents")
