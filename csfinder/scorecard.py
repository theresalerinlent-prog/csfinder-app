# Talks to the College Scorecard and turns its messy answers into rows for our School table.
# It's kept apart from the import script so the conversion part can be tested without internet.
import re
import time

import requests

API = "https://api.data.gov/ed/collegescorecard/v1/schools"

# Every number we ask the government for. Dotted names are how their API spells nested data.
FIELDS = [
    "id",
    "school.name",
    "school.city",
    "school.state",
    "school.school_url",
    "school.ownership",
    "school.online_only",
    "latest.cost.tuition.in_state",
    "latest.cost.tuition.out_of_state",
    "latest.cost.avg_net_price.overall",
    "latest.completion.completion_rate_4yr_150nt",
    "latest.student.retention_rate.four_year.full_time",
    "latest.admissions.admission_rate.overall",
    "latest.earnings.10_yrs_after_entry.median",
    "latest.academics.program.bachelors.computer",
]


def _or_none(value):
    # The API leaves gaps as null. A gap should stay a gap, never turn into a fake zero.
    ok = isinstance(value, (int, float)) and not isinstance(value, bool)
    return value if ok else None


def to_school_row(record, offers_online_cs=False):
    """Turns one Scorecard record into a dict of School columns."""
    url = record.get("school.school_url")
    if url and not re.match(r"^https?://", url):
        # The government leaves off "https://", and a link without it won't open properly.
        url = "https://" + url
    return {
        "unit_id": record["id"],
        "name": record["school.name"],
        "city": record.get("school.city"),
        "state": record.get("school.state"),
        "url": url or None,
        "online_only": record.get("school.online_only") == 1,
        "offers_online_cs": offers_online_cs,
        "is_public": record.get("school.ownership") == 1,  # 1 = public. 2 = private nonprofit. 3 = for-profit.
        "tuition_in_state": _or_none(record.get("latest.cost.tuition.in_state")),
        "tuition_out_state": _or_none(record.get("latest.cost.tuition.out_of_state")),
        "avg_net_price": _or_none(record.get("latest.cost.avg_net_price.overall")),
        "graduation_rate": _or_none(record.get("latest.completion.completion_rate_4yr_150nt")),
        "retention_rate": _or_none(record.get("latest.student.retention_rate.four_year.full_time")),
        "admission_rate": _or_none(record.get("latest.admissions.admission_rate.overall")),
        "median_earnings": _or_none(record.get("latest.earnings.10_yrs_after_entry.median")),
    }


def query(api_key, params):
    all_params = {"api_key": api_key, "fields": ",".join(FIELDS), "per_page": "100", **params}
    res = requests.get(API, params=all_params, timeout=60)
    if not res.ok:
        # Never print the URL here. It has the key in it.
        raise RuntimeError(f"Scorecard said {res.status_code}: {res.text[:300]}")
    return res.json()


def fetch_all(api_key, params):
    """The API hands out results in pages of up to 100, so keep asking until we have them all."""
    rows = []
    page = 0
    while True:
        body = query(api_key, {**params, "page": str(page)})
        rows.extend(body["results"])
        if len(rows) >= body["metadata"]["total"] or not body["results"]:
            return rows
        page += 1
        time.sleep(0.3)  # Gentle on their servers.
