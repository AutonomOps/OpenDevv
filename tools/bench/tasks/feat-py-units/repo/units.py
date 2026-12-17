# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
"""Unit conversion for the lab's data sheets.

Each unit has a factor: metres per unit for lengths, kilograms per unit for masses.
"""

LENGTH = {
    "mm": 0.001,
    "cm": 0.01,
    "m": 1.0,
    "km": 1000.0,
    "in": 0.0254,
    "ft": 0.3048,
    "yd": 0.9144,
    "mi": 1609.344,
}

MASS = {
    "mg": 0.000001,
    "g": 0.001,
    "kg": 1.0,
    "t": 1000.0,
    "oz": 0.028349523125,
    "lb": 0.45359237,
}

_FACTORS = {**LENGTH, **MASS}


def units():
    """Every known unit, sorted."""
    return sorted(_FACTORS)


def convert(value, from_unit, to_unit):
    """value in from_unit, expressed in to_unit: convert(1, "km", "m") == 1000.0."""
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise TypeError("value must be an int or a float")
    for unit in (from_unit, to_unit):
        if unit not in _FACTORS:
            raise ValueError(f"unknown unit: {unit}")
    return value * _FACTORS[from_unit] / _FACTORS[to_unit]
