# Shared setup for every test. Each test gets a brand-new app and an empty in-memory database,
# so tests can't affect each other and nothing ever touches the real Supabase data.
import pytest
from sqlalchemy.pool import StaticPool

from csfinder import create_app
from csfinder.extensions import db
from csfinder.models import School

SCHOOLS = [
    dict(id=1, unit_id=101, name="Budget Online College", state="FL", offers_online_cs=True, avg_net_price=6000, graduation_rate=0.4, retention_rate=0.6),
    dict(id=2, unit_id=102, name="Prestige State University", state="AZ", offers_online_cs=False, avg_net_price=30000, graduation_rate=0.9, retention_rate=0.95, median_earnings=90000),
    dict(id=3, unit_id=103, name="Middle Ground Online", state="FL", offers_online_cs=True, avg_net_price=12000, graduation_rate=0.7, retention_rate=0.8),
]


def make_app(auth_limit=20):
    app = create_app(
        {
            "TESTING": True,
            "SQLALCHEMY_DATABASE_URI": "sqlite://",
            # One shared in-memory database for the whole test.
            "SQLALCHEMY_ENGINE_OPTIONS": {"poolclass": StaticPool, "connect_args": {"check_same_thread": False}},
            "JWT_SECRET": "test-secret-that-is-long-enough-to-be-safe",
            "AUTH_LIMIT": auth_limit,
        }
    )
    with app.app_context():
        db.create_all()
        db.session.add_all(School(**s) for s in SCHOOLS)
        db.session.commit()
    return app


@pytest.fixture
def app():
    return make_app()


@pytest.fixture
def client(app):
    return app.test_client()


@pytest.fixture
def sign_up(client):
    def _sign_up(email="a@example.com"):
        res = client.post("/api/auth/register", json={"email": email, "password": "password123"})
        return {"Authorization": "Bearer " + res.get_json()["token"]}

    return _sign_up
