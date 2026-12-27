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


# ---------- Price label ----------

def test_price_info_says_which_kind_of_price_it_picked():
    from csfinder.score import price_info

    assert price_info({"avgNetPrice": 9000, "tuitionInState": 7000, "tuitionOutState": 20000}) == (7000, "in-state tuition")
    assert price_info({"avgNetPrice": 5000, "tuitionInState": 7000}) == (5000, "net price")
    assert price_info({"tuitionOutState": 12000}) == (12000, "out-of-state tuition")
    assert price_info({"avgNetPrice": 6000, "tuitionInState": 6000}) == (6000, "net price")  # A tie goes to the first kind.
    assert price_info({}) == (None, None)


def test_search_and_compare_and_shortlist_all_name_the_price_kind(client, sign_up):
    first = client.get("/api/schools?online=true").get_json()[0]
    assert first["priceBasis"] == "net price"
    assert client.get("/api/schools/compare?ids=1,3").get_json()[0]["priceBasis"] == "net price"
    headers = sign_up()
    client.post("/api/saved", json={"schoolId": 1}, headers=headers)
    saved = client.get("/api/saved", headers=headers).get_json()[0]["school"]
    assert (saved["price"], saved["priceBasis"]) == (6000, "net price")


# ---------- 100% online filter ----------

def test_online_only_filter_keeps_only_fully_online_schools(app, client):
    from csfinder.extensions import db
    from csfinder.models import School

    with app.app_context():
        db.session.get(School, 3).online_only = True
        db.session.commit()
    names = [s["name"] for s in client.get("/api/schools?online=true&onlineOnly=true").get_json()]
    assert names == ["Middle Ground Online"]
    assert len(client.get("/api/schools?online=true").get_json()) == 2  # Without it, both online schools show.


# ---------- Sorting ----------

def test_sort_by_cheapest_puts_the_lowest_price_first_whatever_the_slider_says(client):
    # The slider is set to "reputation only", which would normally put the pricier school first.
    names = [s["name"] for s in client.get("/api/schools?online=true&costWeight=0&reputationWeight=100&sort=cheapest").get_json()]
    assert names == ["Budget Online College", "Middle Ground Online"]


def test_sort_by_graduation_rate_and_missing_numbers_go_last(client):
    names = [s["name"] for s in client.get("/api/schools?sort=graduation").get_json()]
    assert names == ["Prestige State University", "Middle Ground Online", "Budget Online College"]
    # Only one school has earnings. It comes first, and the others keep their slider order after it.
    names = [s["name"] for s in client.get("/api/schools?sort=earnings").get_json()]
    assert names[0] == "Prestige State University" and len(names) == 3


def test_an_unknown_sort_falls_back_to_best_match(client):
    plain = [s["id"] for s in client.get("/api/schools").get_json()]
    assert [s["id"] for s in client.get("/api/schools?sort=nonsense").get_json()] == plain


# ---------- Pages for the newest tweaks ----------

def test_home_page_has_the_new_controls_and_the_about_page_has_the_quirks_section(client):
    home = client.get("/").get_data(as_text=True)
    assert 'name="sort"' in home and 'name="onlineOnly"' in home
    assert "about.html#quirks" in home
    assert 'id="quirks"' in client.get("/about.html").get_data(as_text=True)
