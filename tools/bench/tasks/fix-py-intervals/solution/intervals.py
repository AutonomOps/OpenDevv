# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
"""Booking windows for the meeting-room planner. An interval is a (start, end) pair of numbers with start <= end."""


def merge_intervals(intervals):
    """Merges overlapping or touching intervals.

    Accepts (start, end) pairs, as tuples or lists, in any order and from any iterable. Returns a new list of
    (start, end) tuples sorted by start in which no two intervals overlap or touch: (1, 3) and (3, 5) become (1, 5).
    The input is never modified. Raises ValueError for a pair whose start is after its end.
    """
    pairs = []
    for start, end in intervals:
        if start > end:
            raise ValueError(f"interval starts after it ends: {(start, end)}")
        pairs.append((start, end))
    merged = []
    for start, end in sorted(pairs):
        if merged and start <= merged[-1][1]:
            merged[-1] = (merged[-1][0], max(merged[-1][1], end))
        else:
            merged.append((start, end))
    return merged


def total_length(intervals):
    """Total time covered by the intervals, counting overlaps once."""
    return sum(end - start for start, end in merge_intervals(intervals))


def free_slots(busy, day_start, day_end):
    """The gaps between busy intervals inside [day_start, day_end], as (start, end) tuples sorted by start."""
    slots = []
    cursor = day_start
    for start, end in merge_intervals(busy):
        if end <= day_start or start >= day_end:
            continue
        if start > cursor:
            slots.append((cursor, start))
        cursor = max(cursor, end)
    if cursor < day_end:
        slots.append((cursor, day_end))
    return slots
