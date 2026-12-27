# Turns a school's numbers into one score from 0 to 100, based on what matters to the person searching.
# The idea is simple: every number gets squeezed onto the same 0 to 1 scale first,
# then we blend them using the weights. Cost counts backwards, since cheaper is better.
import math


def _is_number(value):
    # bool is a kind of int in Python, so rule it out on purpose.
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def _round(x):
    return int(math.floor(x + 0.5))


# The three prices a school can report, and the plain-English name for each.
PRICE_KINDS = [("avgNetPrice", "net price"), ("tuitionInState", "in-state tuition"), ("tuitionOutState", "out-of-state tuition")]


def price_info(school):
    """The cheapest price we know about, and which kind of price it is. Online schools often charge everyone the same."""
    found = [(school.get(key), label) for key, label in PRICE_KINDS if _is_number(school.get(key))]
    if not found:
        return None, None
    return min(found, key=lambda pair: pair[0])  # On a tie, the first one in the list wins.


def price_of(school):
    return price_info(school)[0]


def _reputation(school, max_earnings):
    # "Reputation" isn't one number anywhere, so this blends the closest honest signals:
    # how many students finish, how many stay for year two, and what graduates earn.
    parts = []
    if _is_number(school.get("graduationRate")):
        parts.append(school["graduationRate"])
    if _is_number(school.get("retentionRate")):
        parts.append(school["retentionRate"])
    if _is_number(school.get("medianEarnings")) and max_earnings > 0:
        parts.append(min(school["medianEarnings"] / max_earnings, 1))
    if school.get("abetAccredited"):
        parts.append(1)
    return sum(parts) / len(parts) if parts else None


def _weight(value):
    try:
        n = float(value)
    except (TypeError, ValueError):
        return 0.0
    return max(n, 0.0) if math.isfinite(n) else 0.0


def rank_schools(schools, weights=None):
    """Adds a score to each school (a dict) and sorts best first.

    weights looks like {"cost": 60, "reputation": 40}. They don't have to add up to 100.
    """
    weights = weights or {"cost": 50, "reputation": 50}
    w_cost = _weight(weights.get("cost"))
    w_rep = _weight(weights.get("reputation"))
    total = (w_cost + w_rep) or 1

    prices = [p for p in (price_of(s) for s in schools) if p is not None]
    cheapest = min(prices) if prices else 0
    priciest = max(prices) if prices else 0
    max_earnings = max([s.get("medianEarnings") or 0 for s in schools] + [0])

    ranked = []
    for school in schools:
        price, price_basis = price_info(school)
        # If every school costs the same, nobody gets an edge on price.
        if price is None:
            cost_score = None
        elif priciest == cheapest:
            cost_score = 1
        else:
            cost_score = 1 - (price - cheapest) / (priciest - cheapest)
        rep_score = _reputation(school, max_earnings)

        # A missing number counts as zero, so schools with gaps in their data don't rank higher by default.
        score = (w_cost * (cost_score or 0) + w_rep * (rep_score or 0)) / total * 100
        ranked.append(
            {
                **school,
                "price": price,
                "priceBasis": price_basis,
                "costScore": None if cost_score is None else _round(cost_score * 100),
                "reputationScore": None if rep_score is None else _round(rep_score * 100),
                "score": _round(score),
            }
        )
    # sorted() keeps ties in their original order, which keeps results steady between searches.
    return sorted(ranked, key=lambda s: -s["score"])
