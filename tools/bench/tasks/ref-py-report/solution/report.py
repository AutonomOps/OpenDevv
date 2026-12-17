# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
"""Daily order report for the shop's back office: parse the export, summarize it, format the text."""

HEADER = "order_id,customer,amount,status"
STATUSES = ("paid", "pending", "refunded")


def parse_orders(rows):
    """Parses the lines of an orders export into a list of order dicts, in input order.

    Each dict has order_id (str), customer (str), amount_cents (int) and status (str). The first line must be the
    header order_id,customer,amount,status; blank lines are ignored. Raises ValueError naming the line on bad input.
    """
    lines = list(rows)
    if not lines or lines[0].strip() != HEADER:
        raise ValueError("line 1: expected header " + HEADER)
    orders = []
    for number, line in enumerate(lines[1:], start=2):
        if not line.strip():
            continue
        fields = [field.strip() for field in line.split(",")]
        if len(fields) != 4:
            raise ValueError(f"line {number}: expected 4 fields, got {len(fields)}")
        order_id, customer, amount, status = fields
        try:
            cents = round(float(amount) * 100)
        except (ValueError, OverflowError):
            raise ValueError(f"line {number}: bad amount {amount!r}") from None
        if cents < 0:
            raise ValueError(f"line {number}: bad amount {amount!r}")
        if status not in STATUSES:
            raise ValueError(f"line {number}: unknown status {status!r}")
        orders.append({"order_id": order_id, "customer": customer, "amount_cents": cents, "status": status})
    return orders


def summarize(orders):
    """Totals for a list of orders from parse_orders.

    Returns a dict with count, by_status (paid, pending and refunded counts), revenue_cents (paid orders),
    refund_cents (refunded orders), top_customer (most paid revenue, ties to the alphabetically first name; None
    without paid orders) and top_customer_cents (0 without paid orders).
    """
    by_status = {status: 0 for status in STATUSES}
    revenue = 0
    refunds = 0
    paid_by_customer = {}
    for order in orders:
        by_status[order["status"]] += 1
        if order["status"] == "paid":
            revenue += order["amount_cents"]
            customer = order["customer"]
            paid_by_customer[customer] = paid_by_customer.get(customer, 0) + order["amount_cents"]
        elif order["status"] == "refunded":
            refunds += order["amount_cents"]
    top = None
    top_cents = 0
    for customer in sorted(paid_by_customer):
        if top is None or paid_by_customer[customer] > top_cents:
            top = customer
            top_cents = paid_by_customer[customer]
    return {
        "count": len(orders),
        "by_status": by_status,
        "revenue_cents": revenue,
        "refund_cents": refunds,
        "top_customer": top,
        "top_customer_cents": top_cents,
    }


def _money(cents):
    return f"{cents // 100}.{cents % 100:02d}"


def format_report(summary):
    """The report text for a summary from summarize()."""
    by_status = summary["by_status"]
    top = summary["top_customer"]
    out = [
        f"Orders: {summary['count']} (paid {by_status['paid']}, pending {by_status['pending']}, refunded {by_status['refunded']})",
        f"Revenue: {_money(summary['revenue_cents'])}",
        f"Refunds: {_money(summary['refund_cents'])}",
        f"Top customer: {top} ({_money(summary['top_customer_cents'])})" if top is not None else "Top customer: none",
    ]
    return "\n".join(out) + "\n"


def build_report(rows):
    """Builds the plain-text daily report from the lines of an orders export."""
    return format_report(summarize(parse_orders(rows)))
