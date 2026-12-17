# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import unittest

from report import build_report

EXPORT = [
    "order_id,customer,amount,status",
    "1001,ada,19.99,paid",
    "1002,grace,5.00,refunded",
    "",
    "1003,ada,20.00,paid",
    "1004,linus,7.50,pending",
]


class ReportTest(unittest.TestCase):
    def test_daily_report(self):
        self.assertEqual(
            build_report(EXPORT),
            "Orders: 4 (paid 2, pending 1, refunded 1)\n"
            "Revenue: 39.99\n"
            "Refunds: 5.00\n"
            "Top customer: ada (39.99)\n",
        )

    def test_header_is_required(self):
        with self.assertRaises(ValueError):
            build_report(["1001,ada,19.99,paid"])

    def test_bad_status(self):
        with self.assertRaisesRegex(ValueError, "line 2: unknown status 'lost'"):
            build_report(["order_id,customer,amount,status", "1001,ada,19.99,lost"])


if __name__ == "__main__":
    unittest.main()
