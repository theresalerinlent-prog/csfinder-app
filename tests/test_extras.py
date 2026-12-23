# Tests for the data-as-of line, the compare route, and the About page.
import json

from conftest import make_app


# ---------- Data as of ----------

def test_meta_reports_the_import_date_and_school_count(client):
    body = client.get("/api/meta").get_json()
    assert body["schoolCount"] == 2  # Only 2 of the 3 test schools offer online CS.
    assert body["source"]
    assert body["dataAsOf"] is None or len(body["dataAsOf"]) == 10  # Looks like 2026-12-22.


def test_meta_reads_the_date_from_the_import_file(tmp_path):
    info = tmp_path / "info.json"
    info.write_text(json.dumps({"dataAsOf": "2026-01-15", "source": "Test source"}))
    app = make_app()
    app.config["IMPORT_INFO_PATH"] = str(info)
    body = app.test_client().get("/api/meta").get_json()
    assert (body["dataAsOf"], body["source"]) == ("2026-01-15", "Test source")


def test_meta_still_works_if_the_import_file_is_missing_or_broken(tmp_path):
    app = make_app()
    client = app.test_client()
    app.config["IMPORT_INFO_PATH"] = str(tmp_path / "nope.json")
    assert client.get("/api/meta").get_json()["dataAsOf"] is None
    broken = tmp_path / "broken.json"
    broken.write_text("{ not json")
    app.config["IMPORT_INFO_PATH"] = str(broken)
    assert client.get("/api/meta").status_code == 200


# ---------- Compare ----------

def test_compare_returns_the_schools_in_the_order_asked(client):
    res = client.get("/api/schools/compare?ids=3,1")
    assert res.status_code == 200
    schools = res.get_json()
    assert [s["id"] for s in schools] == [3, 1]
    assert schools[1]["price"] == 6000
    assert "name" in schools[0] and "graduationRate" in schools[0]


def test_compare_is_not_mistaken_for_a_school_id(client):
    # If the route order were wrong, this would be "school 'compare' is not a valid id" (400 with a different message).
    assert "Pick 2 or 3" in client.get("/api/schools/compare").get_json()["error"]


def test_compare_rejects_bad_requests(client):
    for query, status in [
        ("ids=1", 400),  # Too few.
        ("ids=1,2,3,4", 400),  # Too many.
        ("ids=1,1", 400),  # Same school twice.
        ("ids=1,abc", 400),  # Not numbers.
        ("ids=1,999", 404),  # No such school.
    ]:
        assert client.get(f"/api/schools/compare?{query}").status_code == status, query


# ---------- Pages ----------

def test_about_page_and_its_script_are_served(client):
    about = client.get("/about.html")
    assert about.status_code == 200
    assert b"College Scorecard" in about.data
    assert client.get("/asof.js").status_code == 200


def test_pages_only_load_scripts_from_this_site(client):
    # My security headers only allow scripts from the same site, so no page should ask for any other kind.
    for path in ["/", "/about.html"]:
        html = client.get(path).get_data(as_text=True)
        assert "http://" not in html.replace("http://www.w3.org", "")
        assert "<script>" not in html  # No inline scripts either. Those are blocked too.
