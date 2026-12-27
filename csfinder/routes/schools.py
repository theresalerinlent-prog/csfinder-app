# Searching and ranking schools. Anyone can use this, no login needed.
import math

from flask import Blueprint, jsonify, request

from ..models import School
from ..score import price_info, price_of, rank_schools

bp = Blueprint("schools", __name__)


def _num(value, fallback):
    """Turns "?costWeight=70" into a safe number, or falls back to a default if it's junk."""
    if value is None or value == "":
        return fallback
    try:
        n = float(value)
    except ValueError:
        return fallback
    return n if math.isfinite(n) else fallback


# The ways to sort besides "best match". Each is the field to sort by, and whether the biggest comes first.
SORTS = {"cheapest": ("price", False), "earnings": ("medianEarnings", True), "graduation": ("graduationRate", True)}


def _sort_results(ranked, sort):
    if sort not in SORTS:
        return ranked  # "Best match" keeps the order the slider produced.
    field, biggest_first = SORTS[sort]
    has_number = [s for s in ranked if isinstance(s.get(field), (int, float))]
    missing = [s for s in ranked if not isinstance(s.get(field), (int, float))]
    # Schools with no number for this field go to the bottom instead of the top.
    return sorted(has_number, key=lambda s: s[field], reverse=biggest_first) + missing


# Example: /api/schools?online=true&state=FL&maxPrice=15000&costWeight=70&reputationWeight=30&sort=cheapest
@bp.get("/")
def search():
    query = School.query
    if request.args.get("online") == "true":
        query = query.filter(School.offers_online_cs.is_(True))
    if request.args.get("onlineOnly") == "true":
        query = query.filter(School.online_only.is_(True))
    state = request.args.get("state", "")
    if len(state) == 2 and state.isalpha() and state.isascii():
        query = query.filter(School.state == state.upper())
    text = request.args.get("q")
    if text:
        # Escape % and _ so they're searched for as plain characters, not wildcards.
        safe = text[:100].replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
        query = query.filter(School.name.ilike(f"%{safe}%", escape="\\"))

    limit = min(max(int(_num(request.args.get("limit"), 25)), 1), 100)
    max_price = _num(request.args.get("maxPrice"), None)

    # Ranking has to see the whole group to compare fairly, so grab a good-sized batch first.
    candidates = [s.to_dict() for s in query.order_by(School.id).limit(1000)]
    ranked = rank_schools(
        candidates,
        {"cost": _num(request.args.get("costWeight"), 50), "reputation": _num(request.args.get("reputationWeight"), 50)},
    )

    if max_price is not None:
        ranked = [s for s in ranked if price_of(s) is not None and price_of(s) <= max_price]
    ranked = _sort_results(ranked, request.args.get("sort"))
    return jsonify(ranked[:limit])


# Example: /api/schools/compare?ids=3,17,42
# Two or three schools, in the order you asked for. This has to sit above the "/<school_id>" route below,
# otherwise Flask would think "compare" is a school id.
@bp.get("/compare")
def compare():
    parts = [p.strip() for p in request.args.get("ids", "").split(",") if p.strip()]
    try:
        ids = [int(p) for p in parts]
    except ValueError:
        return jsonify(error="ids must be whole numbers, like ?ids=1,2,3."), 400
    if len(set(ids)) != len(ids):
        return jsonify(error="Each school can only be compared once."), 400
    if not 2 <= len(ids) <= 3:
        return jsonify(error="Pick 2 or 3 schools to compare."), 400

    found = {s.id: s for s in School.query.filter(School.id.in_(ids))}
    if len(found) != len(ids):
        return jsonify(error="One of those schools was not found."), 404
    result = []
    for school_id in ids:
        data = found[school_id].to_dict()
        data["price"], data["priceBasis"] = price_info(data)
        result.append(data)
    return jsonify(result)


@bp.get("/<school_id>")
def one_school(school_id):
    try:
        school_id = int(school_id)
    except ValueError:
        return jsonify(error="That school id is not valid."), 400
    school = db.session.get(School, school_id)
    if not school:
        return jsonify(error="School not found."), 404
    return jsonify(school.to_dict())


from ..extensions import db  # noqa: E402  (kept at the bottom so the top reads clean)
