# A tiny route that tells the website where its data came from and when I last loaded it.
import json

from flask import Blueprint, current_app, jsonify

from ..models import School

bp = Blueprint("meta", __name__)


def _read_import_info():
    # The import script writes this file each time it finishes. If it's missing or broken,
    # we just say "unknown" instead of crashing the page footer.
    try:
        with open(current_app.config["IMPORT_INFO_PATH"]) as f:
            info = json.load(f)
        return info if isinstance(info, dict) else {}
    except (OSError, ValueError):
        return {}


@bp.get("/")
def meta():
    info = _read_import_info()
    return jsonify(
        dataAsOf=info.get("dataAsOf"),
        source=info.get("source", "U.S. Department of Education College Scorecard"),
        schoolCount=School.query.filter(School.offers_online_cs.is_(True)).count(),
    )
