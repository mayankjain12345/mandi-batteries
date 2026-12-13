import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Annotated, Literal, Optional

from bson import ObjectId
from dotenv import load_dotenv
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import AliasChoices, BaseModel, BeforeValidator, ConfigDict, Field

load_dotenv(Path(__file__).parent / ".env")

client = AsyncIOMotorClient(os.environ["MONGO_URL"], tz_aware=True)
db = client[os.environ["DB_NAME"]]


def _csv(name: str) -> set[str]:
    return {e.strip().lower() for e in os.environ.get(name, "").split(",") if e.strip()}


ADMIN_EMAILS = _csv("ADMIN_EMAILS")
OTP_SECRET = os.environ["OTP_SECRET"]
TEST_CODE = os.environ.get("TEST_CODE", "")
TEST_MODE = (os.environ.get("TEST_MODE", "false").lower() == "true" and os.environ.get("TEST_LOGINS_ENABLED", "").lower() == "yes"
             and bool(TEST_CODE))
TEST_EMAILS = _csv("TEST_EMAILS")
TEST_ADMIN_EMAILS = _csv("TEST_ADMIN_EMAILS")


def is_admin_email(email: str) -> bool:
    return email in ADMIN_EMAILS or (TEST_MODE and email in TEST_ADMIN_EMAILS)


def is_test_email(email: str) -> bool:
    return TEST_MODE and (email in TEST_EMAILS or email in TEST_ADMIN_EMAILS)


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


PyObjectId = Annotated[str, BeforeValidator(lambda v: str(v) if isinstance(v, ObjectId) else v)]


class BaseDocument(BaseModel):
    model_config = ConfigDict(populate_by_name=True, extra="ignore")
    id: Optional[PyObjectId] = Field(default=None, validation_alias=AliasChoices("_id", "id"), serialization_alias="id")

    @classmethod
    def from_mongo(cls, doc):
        return cls.model_validate(doc) if doc else None

    def to_mongo(self) -> dict:
        return self.model_dump(exclude={"id"})


OrgKind = Literal["supplier", "buyer"]
OrgStatus = Literal["pending", "verified", "rejected"]


class Checks(BaseModel):
    gstin_format_ok: bool
    pan_format_ok: bool
    pan_matches_gstin: bool
    checked_at: datetime


class MonthlyVolume(BaseModel):
    value: float
    unit: Literal["tons", "units"]


class OrgPublicFields(BaseDocument):
    kind: OrgKind
    email: str
    name: str
    org_type: str
    contact_person: str
    mobile: str
    address: str
    city: str
    state: str
    pincode: str
    gstin: str
    pan: str
    checks: Checks
    materials: list[str]
    monthly_volume: Optional[MonthlyVolume] = None
    status: OrgStatus
    rejection_reason: Optional[str] = None
    created_at: datetime
    updated_at: datetime


class OwnOrgOut(OrgPublicFields):
    """What a supplier or buyer sees about their own organisation."""


class Organisation(OrgPublicFields):
    user_id: str
    lat: float
    lng: float
    geo_precision: Literal["pincode", "prefix"]
    is_sample: bool = False


class AdminOrgOut(Organisation):
    """Full record, admin only."""


class StatusHistory(BaseDocument):
    entity_type: str
    entity_id: str
    from_status: Optional[str] = None
    to_status: str
    reason: Optional[str] = None
    internal_note: Optional[str] = None
    actor_user_id: str
    actor_email: str
    actor_role: str
    at: datetime


class InternalNote(BaseDocument):
    entity_type: str
    entity_id: str
    text: str
    author_user_id: str
    author_email: str
    created_at: datetime


async def record_status(org_id: str, from_status, to_status: str, actor, reason: Optional[str] = None) -> None:
    entry = StatusHistory(
        entity_type="organisation", entity_id=org_id, from_status=from_status, to_status=to_status,
        reason=reason, actor_user_id=actor.id, actor_email=actor.email, actor_role=actor.role or "", at=utcnow(),
    )
    await db.status_history.insert_one(entry.to_mongo())
