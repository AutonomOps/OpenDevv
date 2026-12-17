<!-- SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0 -->
# account-signup

Checks run when someone creates an account.

- `password.py`: `check_password`, the password policy.
- `usernames.py`: `normalize_username`, the username rules.

Run the tests with `make test` or `python3 -m unittest discover -s tests` (Python 3.10 or later, no dependencies).
