# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
import unittest
from unittest import mock

import report
from report import build_report, format_report, parse_orders, summarize

HEADER = "order_id,customer,amount,status"
MIXED = [
    HEADER,
    "1001,ada,19.99,paid",
    "1002,grace,5.00,refunded",
    "",
    "  ",
    "1003, ada ,20.00,paid",
    "1004,linus,7.50,pending",
    "1005,grace,39.99,paid",
    "1006,linus,0.10,refunded",
]
TIE = [HEADER, "1,zoe,10.00,paid", "2,bob,4.00,paid", "3,bob,6.00,paid", "4,amy,9.99,paid"]
NONE = [HEADER, "7,ada,3.30,pending", "8,ada,1.00,refunded"]

EMPTY_REPORT = "Orders: 0 (paid 0, pending 0, refunded 0)\nRevenue: 0.00\nRefunds: 0.00\nTop customer: none\n"


class BuildReportOutputTest(unittest.TestCase):
    def test_output_is_byte_identical(self):
        self.assertEqual(
            build_report(MIXED),
            "Orders: 6 (paid 3, pending 1, refunded 2)\nRevenue: 79.98\nRefunds: 5.10\nTop customer: ada (39.99)\n",
        )
        self.assertEqual(
            build_report(TIE),
            "Orders: 4 (paid 4, pending 0, refunded 0)\nRevenue: 29.99\nRefunds: 0.00\nTop customer: bob (10.00)\n",
        )
        self.assertEqual(
            build_report(NONE),
            "Orders: 2 (paid 0, pending 1, refunded 1)\nRevenue: 0.00\nRefunds: 1.00\nTop customer: none\n",
        )
        self.assertEqual(build_report([HEADER]), EMPTY_REPORT)
        self.assertEqual(build_report(iter(TIE)), build_report(TIE))

    def test_errors_are_unchanged(self):
        cases = [
            ([HEADER, "1,ada,abc,paid"], "line 2: bad amount 'abc'"),
            ([HEADER, "", "1,ada,-1,paid"], "line 3: bad amount '-1'"),
            ([HEADER, "1,ada,1.00"], "line 2: expected 4 fields, got 3"),
            ([HEADER, "1,ada,1.00,lost"], "line 2: unknown status 'lost'"),
            ([], "line 1: expected header order_id,customer,amount,status"),
            (["id,customer,amount,status"], "line 1: expected header order_id,customer,amount,status"),
        ]
        for rows, message in cases:
            with self.subTest(rows=rows):
                with self.assertRaises(ValueError) as caught:
                    build_report(rows)
                self.assertEqual(str(caught.exception), message)
                with self.assertRaises(ValueError) as parsed:
                    parse_orders(rows)
                self.assertEqual(str(parsed.exception), message)


class PartsTest(unittest.TestCase):
    def test_parse_orders(self):
        self.assertEqual(
            parse_orders(TIE),
            [
                {"order_id": "1", "customer": "zoe", "amount_cents": 1000, "status": "paid"},
                {"order_id": "2", "customer": "bob", "amount_cents": 400, "status": "paid"},
                {"order_id": "3", "customer": "bob", "amount_cents": 600, "status": "paid"},
                {"order_id": "4", "customer": "amy", "amount_cents": 999, "status": "paid"},
            ],
        )
        self.assertEqual(parse_orders(MIXED)[2], {"order_id": "1003", "customer": "ada", "amount_cents": 2000, "status": "paid"})
        self.assertEqual(parse_orders([HEADER, ""]), [])

    def test_summarize(self):
        self.assertEqual(
            summarize(parse_orders(MIXED)),
            {
                "count": 6,
                "by_status": {"paid": 3, "pending": 1, "refunded": 2},
                "revenue_cents": 7998,
                "refund_cents": 510,
                "top_customer": "ada",
                "top_customer_cents": 3999,
            },
        )
        self.assertEqual(
            summarize([]),
            {
                "count": 0,
                "by_status": {"paid": 0, "pending": 0, "refunded": 0},
                "revenue_cents": 0,
                "refund_cents": 0,
                "top_customer": None,
                "top_customer_cents": 0,
            },
        )

    def test_format_report(self):
        summary = {
            "count": 3,
            "by_status": {"paid": 1, "pending": 1, "refunded": 1},
            "revenue_cents": 105,
            "refund_cents": 7,
            "top_customer": "kim",
            "top_customer_cents": 105,
        }
        self.assertEqual(
            format_report(summary),
            "Orders: 3 (paid 1, pending 1, refunded 1)\nRevenue: 1.05\nRefunds: 0.07\nTop customer: kim (1.05)\n",
        )
        self.assertEqual(format_report({**summary, "top_customer": None, "top_customer_cents": 0}).splitlines()[-1], "Top customer: none")


class CompositionTest(unittest.TestCase):
    def test_build_report_uses_the_three_parts(self):
        summary = {
            "count": 1,
            "by_status": {"paid": 1, "pending": 0, "refunded": 0},
            "revenue_cents": 250,
            "refund_cents": 0,
            "top_customer": "sam",
            "top_customer_cents": 250,
        }
        with mock.patch.object(report, "summarize", return_value=summary):
            self.assertEqual(build_report(TIE), format_report(summary))
        with mock.patch.object(report, "parse_orders", return_value=[]):
            self.assertEqual(build_report(TIE), EMPTY_REPORT)
        with mock.patch.object(report, "format_report", return_value="stub"):
            self.assertEqual(build_report(TIE), "stub")


if __name__ == "__main__":
    unittest.main()
