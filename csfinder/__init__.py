# Builds the whole Flask app. It takes its settings as an input instead of reading them from everywhere.
# That one choice is what lets the tests hand it a throwaway database and run without internet.
import logging
import os

from flask import Flask, jsonify, send_from_directory
from flask_cors import CORS
from flask_limiter import Limiter
from flask_limiter.util import get_remote_address
from flask_talisman import Talisman
from werkzeug.exceptions import HTTPException
from werkzeug.middleware.proxy_fix import ProxyFix

from .auth_utils import BadJson
from .extensions import db, migrate

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def _database_url():
    url = os.environ.get("DATABASE_URL", "")
    # Supabase hands out "postgresql://...". SQLAlchemy needs to be told which driver to use.
    for old in ("postgresql://", "postgres://"):
        if url.startswith(old):
            return "postgresql+psycopg://" + url[len(old):]
    return url


def create_app(config=None):
    app = Flask(__name__, static_folder=os.path.join(ROOT, "public"), static_url_path="")
    # "/api/saved" and "/api/saved/" should both work, with no redirect in between.
    app.url_map.strict_slashes = False
    app.config.update(
        SQLALCHEMY_DATABASE_URI=_database_url(),
        # Checks a connection is still alive before using it. Free databases drop idle ones.
        SQLALCHEMY_ENGINE_OPTIONS={"pool_pre_ping": True, "pool_recycle": 300},
        JWT_SECRET=os.environ.get("JWT_SECRET"),
        AUTH_LIMIT=20,  # Login and sign-up tries allowed per 15 minutes. Plenty for a real person.
        IMPORT_INFO_PATH=os.path.join(ROOT, "data", "import-info.json"),  # When the school data was last loaded.
        MAX_CONTENT_LENGTH=10 * 1024,  # Blocks giant junk requests. 10 KB is far more than we ever need.
    )
    if config:
        app.config.update(config)
    if not app.config["JWT_SECRET"]:
        raise RuntimeError("JWT_SECRET is missing. Add it to your .env file.")
    if not app.config["SQLALCHEMY_DATABASE_URI"]:
        raise RuntimeError("DATABASE_URL is missing. Add it to your .env file.")

    # Hosting sites put a middleman in front of us. This tells Flask to read the visitor's real address
    # from it, otherwise the login limit below would treat everyone on the internet as one person.
    app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1)

    db.init_app(app)
    migrate.init_app(app, db)
    CORS(app)  # Lets a frontend on another address talk to this server.

    # Adds a bundle of safety headers to every response. Render already forces HTTPS for us,
    # so I turn that part off here. Otherwise its own health check could get bounced around.
    Talisman(
        app,
        force_https=False,
        content_security_policy={
            "default-src": "'self'",
            "base-uri": "'self'",
            "font-src": ["'self'", "https:", "data:"],
            "form-action": "'self'",
            "frame-ancestors": "'self'",
            "img-src": ["'self'", "data:"],
            "object-src": "'none'",
            "script-src": "'self'",
            "script-src-attr": "'none'",
            "style-src": ["'self'", "https:", "'unsafe-inline'"],
        },
    )

    # Stops someone from guessing passwords all day.
    limiter = Limiter(get_remote_address, app=app, storage_uri="memory://", default_limits=[])

    from .routes import auth, meta, saved, schools

    limiter.limit(f"{app.config['AUTH_LIMIT']} per 15 minutes")(auth.bp)
    app.register_blueprint(auth.bp, url_prefix="/api/auth")
    app.register_blueprint(meta.bp, url_prefix="/api/meta")
    app.register_blueprint(schools.bp, url_prefix="/api/schools")
    app.register_blueprint(saved.bp, url_prefix="/api/saved")

    # Hosting sites ping this to see if we're alive. It's also the first thing I check when something breaks.
    @app.get("/health")
    def health():
        return jsonify(status="ok")

    @app.get("/")
    def home():
        return send_from_directory(app.static_folder, "index.html")

    # --- Clean answers when something goes wrong ---

    @app.errorhandler(BadJson)
    def bad_json(_):
        return jsonify(error="That request was not valid JSON."), 400

    @app.errorhandler(HTTPException)
    def http_error(err):
        # Anything under /api gets JSON back instead of an HTML error page. Other paths keep the default.
        from flask import request

        if not request.path.startswith("/api") and err.code != 429:
            return err
        messages = {
            404: "Not found.",
            405: "That method is not allowed here.",
            413: "That request was too big.",
            429: "Too many attempts. Please wait a few minutes and try again.",
        }
        return jsonify(error=messages.get(err.code, err.name + ".")), err.code

    # The safety net. Any crash lands here. We log the real error for me, and show the visitor nothing scary.
    @app.errorhandler(Exception)
    def crash(err):
        db.session.rollback()
        logging.getLogger(__name__).exception("Unhandled error")
        return jsonify(error="Something went wrong on our end."), 500

    return app
