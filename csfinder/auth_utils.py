# Everything about proving who someone is: password hashing, login tokens, and the guard for private routes.
import json
from datetime import datetime, timedelta, timezone
from functools import wraps

import bcrypt
import jwt
from flask import current_app, g, jsonify, request

# Used when an email doesn't exist, so a wrong email takes just as long as a wrong password.
# Otherwise the speed difference would tell a stranger which emails have accounts.
_DUMMY_HASH = bcrypt.hashpw(b"not-a-real-password", bcrypt.gensalt(rounds=10))


def hash_password(password):
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt(rounds=10)).decode("utf-8")


def check_password(password, stored_hash):
    # Pass None for "no such user" and we compare against the dummy hash instead.
    target = stored_hash.encode("utf-8") if stored_hash else _DUMMY_HASH
    return bcrypt.checkpw(password.encode("utf-8"), target)


def make_token(user_id):
    now = datetime.now(timezone.utc)
    # PyJWT wants the "sub" (who this is) as text, so the id goes in as a string.
    payload = {"sub": str(user_id), "iat": now, "exp": now + timedelta(days=7)}
    return jwt.encode(payload, current_app.config["JWT_SECRET"], algorithm="HS256")


def login_required(view):
    """Stops the request unless it carries a good token. Sets g.user_id for the route to use."""

    @wraps(view)
    def wrapper(*args, **kwargs):
        parts = request.headers.get("Authorization", "").split(" ")
        if len(parts) != 2 or parts[0] != "Bearer" or not parts[1]:
            return jsonify(error="Please log in first."), 401
        try:
            # Naming the algorithm on purpose. It blocks a known trick where an attacker picks a weaker one.
            payload = jwt.decode(parts[1], current_app.config["JWT_SECRET"], algorithms=["HS256"])
            g.user_id = int(payload["sub"])
        except (jwt.InvalidTokenError, ValueError, KeyError):
            return jsonify(error="Your login expired. Please log in again."), 401
        return view(*args, **kwargs)

    return wrapper


class BadJson(Exception):
    pass


def json_body():
    """The request's JSON as a dict. An empty body is fine ({}). Broken JSON raises BadJson."""
    raw = request.get_data()
    if not raw:
        return {}
    try:
        data = json.loads(raw)
    except ValueError:
        raise BadJson()
    return data if isinstance(data, dict) else {}
