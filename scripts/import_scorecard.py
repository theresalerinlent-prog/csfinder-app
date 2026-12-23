"""Fills the database with real schools from the College Scorecard.

    python scripts/import_scorecard.py --check   Tests the connection and field names. Writes nothing.
    python scripts/import_scorecard.py           Does the real import. Safe to run again anytime.
"""
import json
import os
import sys
from datetime import datetime, timezone

# Lets this file find the csfinder folder when it's run from the project root.
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from dotenv import load_dotenv  # noqa: E402

load_dotenv()

from csfinder import create_app  # noqa: E402
from csfinder.extensions import db  # noqa: E402
from csfinder.models import School  # noqa: E402
from csfinder.scorecard import FIELDS, fetch_all, query, to_school_row  # noqa: E402

CS = "latest.academics.program.bachelors.computer"
# The two columns I fill in by hand. The import must never overwrite them.
HAND_FILLED = {"abet_accredited", "notes"}


def check(api_key):
    print("Asking the Scorecard for a sample of 20 schools...")
    body = query(api_key, {"per_page": "20", "school.degrees_awarded.predominant": "3"})
    print(f"Connection works. {body['metadata']['total']} bachelor's-focused schools in total.\n")
    print("How many of the 20 sample schools had a value for each field:")
    for field in FIELDS:
        filled = sum(1 for r in body["results"] if r.get(field) is not None)
        print(f"  {filled:2d} / 20   {field}")
    print("\nA field with 0 usually means the name is wrong.")


def run(api_key):
    # The Scorecard only lets us filter on some fields, and online_only isn't one of them.
    # So we download every bachelor's-focused school (about 20 pages) and sort through them here.
    print("Downloading bachelor's-focused schools (this takes a minute)...")
    everything = fetch_all(api_key, {"school.degrees_awarded.predominant": "3"})
    print(f"  got {len(everything)} schools")

    # This number says whether a school offers a CS bachelor's. My reading is: 0 = no, 1 = yes,
    # 2 = yes but through distance education, 3 = both. I have NOT confirmed that against the
    # Scorecard's data dictionary yet, so the tally is printed to let me check the guess.
    tally = {}
    for r in everything:
        tally[r.get(CS)] = tally.get(r.get(CS), 0) + 1
    print("  CS program flag values across all schools:", json.dumps({str(k): v for k, v in tally.items()}))

    found = {}  # unit id -> row. A dict stops the same school being added twice.
    for r in everything:
        flag = r.get(CS) or 0
        fully_online = r.get("school.online_only") == 1
        if flag >= 2 or (fully_online and flag >= 1):
            found[r["id"]] = to_school_row(r, offers_online_cs=True)
    print(f"  {len(found)} of them have an online CS bachelor's")

    # Backup plan. If the flag never says "online" (no 2s or 3s), fall back to the hand-picked list.
    if not tally.get(2) and not tally.get(3):
        print("No schools flagged as online-CS, so using the hand-picked list instead...")
        path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "extra-schools.json")
        with open(path) as f:
            names = json.load(f)["names"]
        for name in names:
            body = query(api_key, {"school.name": name, "per_page": "10"})
            match = next((r for r in body["results"] if r["school.name"].lower() == name.lower()), None)
            if match:
                found[match["id"]] = to_school_row(match, offers_online_cs=True)
                print(f'  matched   "{name}"')
            else:
                print(f'  NO MATCH  "{name}"')

    # Save everything. "Upsert" means update if it exists, otherwise create, so re-running is safe.
    with create_app().app_context():
        existing = {s.unit_id: s for s in School.query.all()}
        for row in found.values():
            school = existing.get(row["unit_id"])
            if school is None:
                db.session.add(School(**row))
            else:
                for key, value in row.items():
                    if key not in HAND_FILLED:
                        setattr(school, key, value)
        db.session.commit()
    # Remember when this happened, so the website can say how fresh its data is.
    info_path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "import-info.json")
    with open(info_path, "w") as f:
        json.dump(
            {"dataAsOf": datetime.now(timezone.utc).date().isoformat(), "source": "U.S. Department of Education College Scorecard"},
            f,
            indent=2,
        )
        f.write("\n")
    print(f"\nDone. {len(found)} schools saved. Commit data/import-info.json so the site shows today's date.")


if __name__ == "__main__":
    key = os.environ.get("SCORECARD_API_KEY")
    if not key:
        sys.exit("SCORECARD_API_KEY is missing from your .env file.")
    try:
        check(key) if "--check" in sys.argv else run(key)
    except Exception as err:  # noqa: BLE001
        sys.exit(f"\nSomething went wrong: {err}")
