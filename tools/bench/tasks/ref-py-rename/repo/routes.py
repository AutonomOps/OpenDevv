# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
"""Route maths for the delivery planner."""

from geo import dist


def route_length(points):
    """Total length in kilometres of a route through the points, in order."""
    return sum(dist(a, b) for a, b in zip(points, points[1:]))


def nearest(point, candidates):
    """The candidate closest to point. Raises ValueError for an empty list."""
    if not candidates:
        raise ValueError("no candidates")
    return min(candidates, key=lambda candidate: dist(point, candidate))


def legs(points):
    """(start, end, km) for each leg of the route, with km rounded to one decimal."""
    return [(a, b, round(dist(a, b), 1)) for a, b in zip(points, points[1:])]
