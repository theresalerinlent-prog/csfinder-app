# A person's shortlist. Every route here needs a login, and every query is
# filtered by user id so nobody can ever see or change someone else's list.
from flask import Blueprint, g, jsonify
from sqlalchemy.exc import IntegrityError

from ..auth_utils import json_body, login_required
from ..extensions import db
from ..models import SavedSchool, School

bp = Blueprint("saved", __name__)


@bp.get("/")
@login_required
def list_saved():
    rows = SavedSchool.query.filter_by(user_id=g.user_id).order_by(SavedSchool.created_at.desc(), SavedSchool.id.desc()).all()
    return jsonify([r.to_dict(with_school=True) for r in rows])


@bp.post("/")
@login_required
def save_school():
    data = json_body()
    school_id, note = data.get("schoolId"), data.get("note")
    # True and False count as whole numbers in Python, so rule them out on purpose.
    if not isinstance(school_id, int) or isinstance(school_id, bool):
        return jsonify(error="schoolId must be a whole number."), 400
    if "note" in data and (not isinstance(note, str) or len(note) > 500):
        return jsonify(error="Notes can be up to 500 characters."), 400
    if not db.session.get(School, school_id):
        return jsonify(error="School not found."), 404

    # Saving the same school twice just updates the note instead of making a duplicate.
    row = SavedSchool.query.filter_by(user_id=g.user_id, school_id=school_id).first()
    if row:
        row.note = note
    else:
        row = SavedSchool(user_id=g.user_id, school_id=school_id, note=note)
        db.session.add(row)
    try:
        db.session.commit()
    except IntegrityError:
        # Two saves of the same school at the exact same moment. The second one just updates the note.
        db.session.rollback()
        row = SavedSchool.query.filter_by(user_id=g.user_id, school_id=school_id).first()
        row.note = note
        db.session.commit()
    return jsonify(row.to_dict()), 201


@bp.delete("/<school_id>")
@login_required
def remove_school(school_id):
    try:
        school_id = int(school_id)
    except ValueError:
        return jsonify(error="That school id is not valid."), 400
    SavedSchool.query.filter_by(user_id=g.user_id, school_id=school_id).delete()
    db.session.commit()
    return "", 204
