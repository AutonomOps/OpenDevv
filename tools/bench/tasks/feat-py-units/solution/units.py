# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
"""Unit conversion for the lab's data sheets.

Each length and mass unit has a factor: metres per unit for lengths, kilograms per unit for masses. Temperatures
have different zero points, so they convert through kelvin instead. Units of different categories never convert.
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

_TO_KELVIN = {
    "c": lambda value: value + 273.15,
    "f": lambda value: (value - 32) * 5 / 9 + 273.15,
    "k": lambda value: value,
}

_FROM_KELVIN = {
    "c": lambda kelvin: kelvin - 273.15,
    "f": lambda kelvin: (kelvin - 273.15) * 9 / 5 + 32,
    "k": lambda kelvin: kelvin,
}

_CATEGORIES = {"length": LENGTH, "mass": MASS, "temperature": _TO_KELVIN}


def category(unit):
    """"length", "mass" or "temperature"; ValueError for an unknown unit."""
    for name, table in _CATEGORIES.items():
        if unit in table:
            return name
    raise ValueError(f"unknown unit: {unit}")


def units():
    """Every known unit, sorted."""
    return sorted(unit for table in _CATEGORIES.values() for unit in table)


def convert(value, from_unit, to_unit):
    """value in from_unit, expressed in to_unit: convert(1, "km", "m") == 1000.0, convert(100, "c", "f") == 212.0."""
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise TypeError("value must be an int or a float")
    source, target = category(from_unit), category(to_unit)
    if source != target:
        raise ValueError(f"cannot convert {from_unit} ({source}) to {to_unit} ({target})")
    if source == "temperature":
        kelvin = _TO_KELVIN[from_unit](value)
        if kelvin < 0:
            raise ValueError(f"{value} {from_unit} is below absolute zero")
        return _FROM_KELVIN[to_unit](kelvin)
    table = _CATEGORIES[source]
    return value * table[from_unit] / table[to_unit]
