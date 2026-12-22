# Run everything with: pytest
from conftest import make_app


def test_health_check_answers_ok(client):
    res = client.get("/health")
    assert (res.status_code, res.get_json()) == (200, {"status": "ok"})


def test_home_page_is_served(client):
    res = client.get("/")
    assert res.status_code == 200
    assert b"CSFinder" in res.data


def test_register_then_log_in_and_duplicates_are_refused(client):
    creds = {"email": "Me@Example.com", "password": "password123"}
    assert client.post("/api/auth/register", json=creds).status_code == 201
    # The same email in different capitals is still the same email.
    assert client.post("/api/auth/register", json={**creds, "email": "me@example.com"}).status_code == 409
    login = client.post("/api/auth/login", json=creds)
    assert login.status_code == 200 and login.get_json()["token"]
    assert client.post("/api/auth/login", json={**creds, "password": "wrongwrong"}).status_code == 401
    assert client.post("/api/auth/login", json={"email": "nobody@example.com", "password": "password123"}).status_code == 401


def test_wrong_email_and_wrong_password_look_the_same(client):
    client.post("/api/auth/register", json={"email": "a@example.com", "password": "password123"})
    wrong_pw = client.post("/api/auth/login", json={"email": "a@example.com", "password": "nope-nope"})
    wrong_email = client.post("/api/auth/login", json={"email": "b@example.com", "password": "nope-nope"})
    assert wrong_pw.get_json() == wrong_email.get_json()


def test_passwords_are_stored_hashed(app, client):
    from csfinder.models import User

    client.post("/api/auth/register", json={"email": "a@example.com", "password": "password123"})
    with app.app_context():
        stored = User.query.one().password_hash
    assert stored != "password123" and stored.startswith("$2")


def test_bad_sign_ups_are_rejected(client):
    for body in [{}, {"email": "nope", "password": "password123"}, {"email": "a@b.co", "password": "short"}, {"email": "a@b.co", "password": "x" * 73}]:
        assert client.post("/api/auth/register", json=body).status_code == 400


def test_searching_ranks_by_the_weights_you_choose(client):
    cheap = client.get("/api/schools?costWeight=95&reputationWeight=5").get_json()
    assert cheap[0]["name"] == "Budget Online College"
    prestige = client.get("/api/schools?costWeight=5&reputationWeight=95").get_json()
    assert prestige[0]["name"] == "Prestige State University"


def test_filters_narrow_the_results(client):
    online = client.get("/api/schools?online=true").get_json()
    assert sorted(s["id"] for s in online) == [1, 3]
    assert [s["id"] for s in client.get("/api/schools?maxPrice=10000").get_json()] == [1]
    assert len(client.get("/api/schools?q=prestige").get_json()) == 1
    assert len(client.get("/api/schools?state=fl").get_json()) == 2
    assert client.get("/api/schools/999").status_code == 404
    assert client.get("/api/schools/abc").status_code == 400


def test_search_text_is_not_treated_as_a_wildcard(client):
    assert client.get("/api/schools?q=%25").get_json() == []


def test_results_use_the_names_the_website_expects(client):
    school = client.get("/api/schools?limit=1").get_json()[0]
    for key in ("id", "name", "offersOnlineCs", "avgNetPrice", "graduationRate", "price", "costScore", "reputationScore", "score"):
        assert key in school


def test_the_shortlist_needs_a_login(client):
    assert client.get("/api/saved").status_code == 401
    assert client.get("/api/saved", headers={"Authorization": "Bearer junk"}).status_code == 401


def test_save_update_a_note_list_and_remove_a_school(client, sign_up):
    auth = sign_up()
    assert client.post("/api/saved", json={"schoolId": 1, "note": "cheapest"}, headers=auth).status_code == 201
    client.post("/api/saved", json={"schoolId": 1, "note": "still cheapest"}, headers=auth)
    saved = client.get("/api/saved", headers=auth).get_json()
    assert len(saved) == 1
    assert saved[0]["note"] == "still cheapest"
    assert saved[0]["schoolId"] == 1
    assert saved[0]["school"]["name"] == "Budget Online College"
    assert client.post("/api/saved", json={"schoolId": 999}, headers=auth).status_code == 404
    assert client.post("/api/saved", json={"schoolId": "x"}, headers=auth).status_code == 400
    assert client.post("/api/saved", json={"schoolId": 1, "note": "x" * 501}, headers=auth).status_code == 400
    assert client.delete("/api/saved/1", headers=auth).status_code == 204
    assert client.get("/api/saved", headers=auth).get_json() == []


def test_people_never_see_each_others_shortlists(client, sign_up):
    alice, bob = sign_up("alice@example.com"), sign_up("bob@example.com")
    client.post("/api/saved", json={"schoolId": 2}, headers=alice)
    assert client.get("/api/saved", headers=bob).get_json() == []
    client.delete("/api/saved/2", headers=bob)  # Bob tries to delete Alice's entry.
    assert len(client.get("/api/saved", headers=alice).get_json()) == 1


def test_a_token_signed_with_a_different_secret_is_refused(client):
    import jwt

    fake = jwt.encode({"sub": "1"}, "some-other-secret-that-is-long-enough!!", algorithm="HS256")
    assert client.get("/api/saved", headers={"Authorization": f"Bearer {fake}"}).status_code == 401


def test_broken_json_and_unknown_api_paths_get_clean_answers(client):
    assert client.get("/api/nothing-here").status_code == 404
    assert client.get("/api/nothing-here").is_json
    res = client.post("/api/auth/login", data="{ this is not json", content_type="application/json")
    assert res.status_code == 400
    assert res.get_json()["error"] == "That request was not valid JSON."


def test_giant_requests_are_refused(client):
    res = client.post("/api/auth/login", data="x" * 20000, content_type="application/json")
    assert res.status_code == 413


def test_too_many_login_attempts_get_blocked():
    client = make_app(auth_limit=3).test_client()
    attempt = lambda: client.post("/api/auth/login", json={"email": "x@example.com", "password": "wrongwrong"})
    assert [attempt().status_code for _ in range(3)] == [401, 401, 401]
    blocked = attempt()
    assert blocked.status_code == 429
    assert "Too many attempts" in blocked.get_json()["error"]


def test_security_headers_are_on(client):
    res = client.get("/health")
    assert res.headers["X-Content-Type-Options"] == "nosniff"
    assert "default-src 'self'" in res.headers["Content-Security-Policy"]
