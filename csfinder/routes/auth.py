# Sign up and log in.
# We never store passwords. We store a scrambled version (a hash) that can't be turned back into the original.
import re

from flask import Blueprint, jsonify
from sqlalchemy.exc import IntegrityError

from ..auth_utils import check_password, hash_password, json_body, make_token
from ..extensions import db
from ..models import User

bp = Blueprint("auth", __name__)

EMAIL_RE = re.compile(r"^[^\s@]+@[^\s@]+\.[^\s@]+$")


def _email_ok(email):
    return isinstance(email, str) and len(email) <= 254 and EMAIL_RE.match(email) is not None


@bp.post("/register")
def register():
    data = json_body()
    email, password = data.get("email"), data.get("password")
    if not _email_ok(email):
        return jsonify(error="Please enter a valid email."), 400
    # bcrypt only reads the first 72 bytes, so anything longer adds nothing. Bytes, not characters,
    # because one emoji is several bytes.
    if not isinstance(password, str) or len(password) < 8 or len(password.encode("utf-8")) > 72:
        return jsonify(error="Password needs to be 8 to 72 characters."), 400

    clean_email = email.strip().lower()
    if User.query.filter_by(email=clean_email).first():
        return jsonify(error="That email already has an account."), 409

    user = User(email=clean_email, password_hash=hash_password(password))
    db.session.add(user)
    try:
        db.session.commit()
    except IntegrityError:
        # Two people signing up with the same email at the exact same moment.
        db.session.rollback()
        return jsonify(error="That email already has an account."), 409
    return jsonify(token=make_token(user.id), email=user.email), 201


@bp.post("/login")
def login():
    data = json_body()
    email, password = data.get("email"), data.get("password")
    if not _email_ok(email) or not isinstance(password, str):
        return jsonify(error="Enter your email and password."), 400
    user = User.query.filter_by(email=email.strip().lower()).first()
    # A password that's too long for bcrypt can't match anything, so treat it as a plain wrong password.
    too_long = len(password.encode("utf-8")) > 72
    match = check_password("x" if too_long else password, user.password_hash if user else None)
    # Same message for both cases on purpose. It never says which part was wrong.
    if not user or too_long or not match:
        return jsonify(error="Wrong email or password."), 401
    return jsonify(token=make_token(user.id), email=user.email)
