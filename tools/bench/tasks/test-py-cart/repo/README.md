<!-- SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0 -->
# shop-checkout

The shop's cart and the way it shows prices. Money is `decimal.Decimal` throughout.

- `cart.py`: `Cart`, with discount codes.
- `money.py`: `format_money`.

Run the tests with `make test` or `python3 -m unittest discover -s tests` (Python 3.10 or later, no dependencies).
