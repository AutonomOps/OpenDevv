# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import unittest

from bank import Account, InsufficientFunds


class HiddenTransferTest(unittest.TestCase):
    def setUp(self):
        self.ann = Account("ann", 1000)
        self.bob = Account("bob")

    def test_transfer_moves_money(self):
        self.ann.transfer(self.bob, 250)
        self.assertEqual(self.ann.balance, 750)
        self.assertEqual(self.bob.balance, 250)

    def test_transfer_of_everything(self):
        self.ann.transfer(self.bob, 1000)
        self.assertEqual(self.ann.balance, 0)
        self.assertEqual(self.bob.balance, 1000)

    def test_insufficient_funds_changes_nothing(self):
        with self.assertRaises(InsufficientFunds):
            self.ann.transfer(self.bob, 1001)
        self.assertEqual(self.ann.balance, 1000)
        self.assertEqual(self.bob.balance, 0)
        self.assertEqual(self.ann.statement(), [])
        self.assertEqual(self.bob.statement(), [])

    def test_invalid_amounts_change_nothing(self):
        for bad in (0, -5, 2.5, True, "10"):
            with self.assertRaises(ValueError):
                self.ann.transfer(self.bob, bad)
        self.assertEqual(self.ann.balance, 1000)
        self.assertEqual(self.bob.balance, 0)
        self.assertEqual(self.ann.statement(), [])

    def test_invalid_targets(self):
        with self.assertRaises(ValueError):
            self.ann.transfer(self.ann, 10)
        with self.assertRaises(ValueError):
            self.ann.transfer("bob", 10)
        with self.assertRaises(ValueError):
            self.ann.transfer(None, 10)
        self.assertEqual(self.ann.balance, 1000)
        self.assertEqual(self.ann.statement(), [])


class HiddenStatementTest(unittest.TestCase):
    def test_statement_lists_transactions_with_running_balances(self):
        ann = Account("ann", 100)
        bob = Account("bob")
        ann.deposit(50)
        ann.withdraw(30)
        ann.transfer(bob, 20)
        self.assertEqual(ann.statement(), [
            {"kind": "deposit", "amount": 50, "balance": 150},
            {"kind": "withdrawal", "amount": 30, "balance": 120},
            {"kind": "transfer_out", "amount": 20, "balance": 100, "counterparty": "bob"},
        ])
        self.assertEqual(bob.statement(), [
            {"kind": "transfer_in", "amount": 20, "balance": 20, "counterparty": "ann"},
        ])

    def test_failed_operations_are_not_recorded(self):
        ann = Account("ann", 10)
        with self.assertRaises(InsufficientFunds):
            ann.withdraw(50)
        with self.assertRaises(ValueError):
            ann.deposit(0)
        ann.deposit(5)
        self.assertEqual(ann.statement(), [{"kind": "deposit", "amount": 5, "balance": 15}])

    def test_new_account_has_an_empty_statement(self):
        self.assertEqual(Account("cy", 500).statement(), [])

    def test_statement_is_a_copy(self):
        ann = Account("ann")
        ann.deposit(40)
        first = ann.statement()
        first.append({"kind": "deposit", "amount": 1, "balance": 41})
        first[0]["amount"] = 999
        self.assertEqual(ann.statement(), [{"kind": "deposit", "amount": 40, "balance": 40}])

    def test_transfers_both_ways(self):
        ann = Account("ann", 100)
        bob = Account("bob", 100)
        ann.transfer(bob, 60)
        bob.transfer(ann, 10)
        self.assertEqual([entry["balance"] for entry in ann.statement()], [40, 50])
        self.assertEqual([entry["kind"] for entry in bob.statement()], ["transfer_in", "transfer_out"])
        self.assertEqual(bob.balance, 150)


if __name__ == "__main__":
    unittest.main()
