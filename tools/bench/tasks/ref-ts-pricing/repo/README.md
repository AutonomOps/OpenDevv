<!-- SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0 -->
# checkout-receipts

Prices, tax and printed receipts for the checkout. Amounts are integer cents.

- `src/app.ts`: pricing rules (`TAX_RATES`, `applyDiscount`, `taxFor`, `lineTotal`) and receipt output
  (`formatCents`, `receipt`).

Run the tests with `npm test` (Node 22 or later, no dependencies; TypeScript runs through Node's type stripping).
