"""Works out which people on different pages are the same person, from what they look like."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

# How alike two groups must be on average, from -1 to 1, to be the same person.
ALIKE = 0.55


@dataclass
class Seen:
    """Someone on a page."""

    page: str
    group: int
    """People on one page with the same number are the same person."""
    looks: np.ndarray
    """A direction of length 1: the closer two are, the more alike they look."""
    who: str | None = None
    """The character this is, once that is known."""


def group(people: list[Seen], alike: float = ALIKE) -> list[list[int]]:
    """
    Everyone, as groups of indexes that are each one person. It keeps joining the two groups that
    look most alike, but never two known characters, nor two different people of one page.
    """
    start: dict[tuple, list[int]] = {}
    for i, person in enumerate(people):
        key = ("known", person.who) if person.who else (person.page, person.group)
        start.setdefault(key, []).append(i)
    groups = list(start.values())
    if len(groups) < 2:
        return groups

    looks = np.stack([p.looks for p in people]).astype(np.float32)
    # The average of how alike everyone in two groups is equals the product of their averages.
    totals = np.stack([looks[g].sum(0) for g in groups])
    sizes = np.array([len(g) for g in groups], np.float32)
    names = {page: n for n, page in enumerate(dict.fromkeys(p.page for p in people))}
    pages = np.zeros((len(groups), len(names)), bool)
    for n, members in enumerate(groups):
        pages[n, [names[people[i].page] for i in members]] = True
    known = np.array([key[0] == "known" for key in start])

    scores = (totals / sizes[:, None]) @ (totals / sizes[:, None]).T
    scores[(pages.astype(np.float32) @ pages.T.astype(np.float32)) > 0] = -np.inf
    scores[np.ix_(known, known)] = -np.inf
    np.fill_diagonal(scores, -np.inf)
    while True:
        a, b = np.unravel_index(scores.argmax(), scores.shape)
        if scores[a, b] <= alike:
            return [g for g in groups if g]
        groups[a] += groups[b]
        groups[b] = []
        totals[a] += totals[b]
        sizes[a] += sizes[b]
        pages[a] |= pages[b]
        known[a] |= known[b]
        row = (totals / sizes[:, None]) @ (totals[a] / sizes[a])
        row[(pages & pages[a]).any(1) | (known & known[a])] = -np.inf
        row[[a, *(n for n, g in enumerate(groups) if not g)]] = -np.inf
        scores[a], scores[:, a] = row, row
        scores[b], scores[:, b] = -np.inf, -np.inf
