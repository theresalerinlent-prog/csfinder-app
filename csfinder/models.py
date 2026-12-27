# Describes every table. These match the tables that were already in Supabase,
# so the names look a little odd (capital letters, camelCase). That's on purpose:
# the first version of this project used Prisma, which named them that way, and I kept the
# live data instead of starting over.
from datetime import datetime

from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import relationship

from .extensions import db
from .score import price_info


def _now():
    return datetime.utcnow()


class School(db.Model):
    __tablename__ = "School"

    id = Column(Integer, primary_key=True)
    # The government's ID for the school. Lets us re-import without making duplicates.
    unit_id = Column("unitId", Integer, unique=True, nullable=False)
    name = Column(String, nullable=False)
    city = Column(String)
    state = Column(String)
    url = Column(String)
    online_only = Column("onlineOnly", Boolean, nullable=False, default=False)
    # Has an online computer science bachelor's, even if it also has a campus.
    offers_online_cs = Column("offersOnlineCs", Boolean, nullable=False, default=False)
    is_public = Column("isPublic", Boolean, nullable=False, default=False)

    # Cost. A blank (None) means the school didn't report it. It never means zero.
    tuition_in_state = Column("tuitionInState", Integer)
    tuition_out_state = Column("tuitionOutState", Integer)
    avg_net_price = Column("avgNetPrice", Integer)  # What students actually pay after aid.

    # Outcomes. These stand in for "reputation", since no free, honest ranking exists.
    graduation_rate = Column("graduationRate", Float)  # 0 to 1
    retention_rate = Column("retentionRate", Float)  # 0 to 1. How many come back for year two.
    admission_rate = Column("admissionRate", Float)  # 0 to 1
    median_earnings = Column("medianEarnings", Integer)  # 10 years after starting.

    # The two I check by hand. The import never overwrites them.
    abet_accredited = Column("abetAccredited", Boolean, nullable=False, default=False)
    notes = Column(String)

    def to_dict(self):
        # The website expects camelCase names, so that's what the API sends.
        return {
            "id": self.id,
            "unitId": self.unit_id,
            "name": self.name,
            "city": self.city,
            "state": self.state,
            "url": self.url,
            "onlineOnly": self.online_only,
            "offersOnlineCs": self.offers_online_cs,
            "isPublic": self.is_public,
            "tuitionInState": self.tuition_in_state,
            "tuitionOutState": self.tuition_out_state,
            "avgNetPrice": self.avg_net_price,
            "graduationRate": self.graduation_rate,
            "retentionRate": self.retention_rate,
            "admissionRate": self.admission_rate,
            "medianEarnings": self.median_earnings,
            "abetAccredited": self.abet_accredited,
            "notes": self.notes,
        }


class User(db.Model):
    __tablename__ = "User"

    id = Column(Integer, primary_key=True)
    email = Column(String, unique=True, nullable=False)
    # Never the real password. Only the scrambled version.
    password_hash = Column("passwordHash", String, nullable=False)
    created_at = Column("createdAt", DateTime, nullable=False, default=_now)


class SavedSchool(db.Model):
    """Joins a user to a school they want to keep an eye on."""

    __tablename__ = "SavedSchool"
    # You can only save a school once.
    __table_args__ = (UniqueConstraint("userId", "schoolId", name="SavedSchool_userId_schoolId_key"),)

    id = Column(Integer, primary_key=True)
    user_id = Column("userId", Integer, ForeignKey("User.id", ondelete="CASCADE"), nullable=False)
    school_id = Column("schoolId", Integer, ForeignKey("School.id", ondelete="CASCADE"), nullable=False)
    note = Column(String)
    created_at = Column("createdAt", DateTime, nullable=False, default=_now)

    school = relationship("School")

    def to_dict(self, with_school=False):
        data = {
            "id": self.id,
            "userId": self.user_id,
            "schoolId": self.school_id,
            "note": self.note,
            "createdAt": self.created_at.isoformat() + "Z",
        }
        if with_school:
            school = self.school.to_dict()
            school["price"], school["priceBasis"] = price_info(school)
            data["school"] = school
        return data
