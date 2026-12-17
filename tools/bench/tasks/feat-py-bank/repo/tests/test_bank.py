# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import unittest

from bank import Account, InsufficientFunds


class AccountTest(unittest.TestCase):
    def test_opening_balance(self):
        self.assertEqual(Account("ann").balance, 0)
        self.assertEqual(Account("ann", 250).balance, 250)
        with self.assertRaises(ValueError):
            Account("ann", -1)
        with self.assertRaises(ValueError):
            Account("", 10)

    def test_deposit_and_withdraw(self):
        acct = Account("ann", 100)
        acct.deposit(50)
        acct.withdraw(30)
        self.assertEqual(acct.balance, 120)

    def test_withdrawing_too_much(self):
        acct = Account("ann", 10)
        with self.assertRaises(InsufficientFunds):
            acct.withdraw(11)
        self.assertEqual(acct.balance, 10)

    def test_amounts_are_positive_cents(self):
        acct = Account("ann", 10)
        for bad in (0, -5, 2.5, True, "5"):
            with self.assertRaises(ValueError):
                acct.deposit(bad)
        self.assertEqual(acct.balance, 10)


if __name__ == "__main__":
    unittest.main()
