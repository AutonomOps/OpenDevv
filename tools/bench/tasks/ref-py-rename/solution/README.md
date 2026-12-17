<!-- SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0 -->
# delivery-planner

Distance maths for the delivery planner. Points are `(latitude, longitude)` tuples in degrees.

- `geo.py`: great-circle distance (`haversine_km`) and `within`. `dist` is a deprecated alias of `haversine_km`.
- `routes.py`: `route_length`, `nearest` and `legs`, built on `geo`.

Run the tests with `make test` or `python3 -m unittest discover -s tests` (Python 3.10 or later, no dependencies).
