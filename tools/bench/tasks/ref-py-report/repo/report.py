# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
"""Daily order report for the shop's back office."""

HEADER = "order_id,customer,amount,status"
STATUSES = ("paid", "pending", "refunded")


def build_report(rows):
    """Builds the plain-text daily report from the lines of an orders export.

    The first line must be the header order_id,customer,amount,status. Blank lines are ignored. Amounts are
    decimal strings such as 19.99. Revenue counts paid orders and refunds count refunded orders. The top customer
    is the one with the most paid revenue; ties go to the alphabetically first name.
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

    counts = {status: 0 for status in STATUSES}
    revenue = 0
    refunds = 0
    paid_by_customer = {}
    for order in orders:
        counts[order["status"]] += 1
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

    def money(cents):
        return f"{cents // 100}.{cents % 100:02d}"

    out = [
        f"Orders: {len(orders)} (paid {counts['paid']}, pending {counts['pending']}, refunded {counts['refunded']})",
        f"Revenue: {money(revenue)}",
        f"Refunds: {money(refunds)}",
        f"Top customer: {top} ({money(top_cents)})" if top is not None else "Top customer: none",
    ]
    return "\n".join(out) + "\n"
