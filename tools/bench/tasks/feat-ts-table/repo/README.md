<!-- SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0 -->
# report-table

Plain-text tables for the nightly report e-mails. Node runs the `.ts` files directly (type stripping), so the code
uses erasable syntax only and imports with `.ts` extensions.

- `src/table.ts`: `renderTable(columns, rows)`.

Run the tests with `npm test` (Node 22 or later, no dependencies).
