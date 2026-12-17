# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
"""Great-circle helpers for the delivery planner. Points are (latitude, longitude) tuples in degrees."""

import math
import warnings

EARTH_RADIUS_KM = 6371.0


def haversine_km(a, b):
    """Great-circle distance between two points in kilometres (haversine formula)."""
    lat1, lon1 = map(math.radians, a)
    lat2, lon2 = map(math.radians, b)
    dlat = lat2 - lat1
    dlon = lon2 - lon1
    h = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
    return 2 * EARTH_RADIUS_KM * math.asin(math.sqrt(h))


def dist(a, b):
    """Deprecated alias of haversine_km(), kept for old callers."""
    warnings.warn("geo.dist() is deprecated; use geo.haversine_km() instead", DeprecationWarning, stacklevel=2)
    return haversine_km(a, b)


def within(a, b, km):
    """True when b is at most km kilometres from a."""
    return haversine_km(a, b) <= km
