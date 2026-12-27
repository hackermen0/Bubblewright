"""Links speech bubbles to the people who say them.

Only bubbles with a tail get a speaker: on 39 test pages 90% of those were right, but only 60% of
the thoughts and narration without one. A wrong speaker is worse than none.
"""

from __future__ import annotations

HAS_TAIL = 0.3
SAYS_IT = 0.35
INSIDE = 0.5  # how much of a text must be in a bubble to be its text


def find(bubbles: list[tuple[int, list[dict]]], texts: list[dict], who: list[str | None]) -> dict:
    """
    The speakers that are known, by bubble id. `bubbles` are ids with outlines. Each of `texts`
    has a box, how likely it has a tail, and how likely each person says it. `who` are the
    people on the page, with None for those nobody has named.
    """
    speakers = {}
    for bubble_id, points in bubbles:
        xs, ys = [p["x"] for p in points], [p["y"] for p in points]
        bubble = (min(xs), min(ys), max(xs), max(ys))
        chances: dict[str | None, float] = {}
        for text in texts:
            if text["tail"] < HAS_TAIL or not _is_inside(text["box"], bubble):
                continue
            for person, chance in zip(who, text["said_by"]):
                chances[person] = max(chance, chances.get(person, 0))
        best = max(chances, key=lambda person: chances[person], default=None)
        if best is not None and chances[best] > SAYS_IT:
            speakers[bubble_id] = best
    return speakers


def _is_inside(text: list[float], bubble: tuple[float, float, float, float]) -> bool:
    x1, y1, x2, y2 = text
    width = min(bubble[2], x2) - max(bubble[0], x1)
    height = min(bubble[3], y2) - max(bubble[1], y1)
    return width > 0 and height > 0 and width * height > INSIDE * (x2 - x1) * (y2 - y1)
