import json
import re
from pathlib import Path
from typing import Optional

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from pymongo.errors import DuplicateKeyError

from auth import CurrentUser, get_current_user, require_role
from constants import BATTERY_TYPES, BUYER_TYPES, OPTIONS, STATES, SUPPLIER_TYPES
from core import Checks, MonthlyVolume, Organisation, OwnOrgOut, db, record_status, utcnow

GSTIN_RE = re.compile(r"^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$")
PAN_RE = re.compile(r"^[A-Z]{5}[0-9]{4}[A-Z]$")
MOBILE_RE = re.compile(r"^[6-9][0-9]{9}$")
PINCODE_RE = re.compile(r"^[1-9][0-9]{5}$")

_PIN_DATA = json.loads((Path(__file__).parent / "data" / "pincodes.json").read_text())
_PINS, _PREFIXES = _PIN_DATA["pins"], _PIN_DATA["prefixes"]
_BATTERY_IDS = {b["id"] for b in BATTERY_TYPES}
_TYPE_IDS = {"supplier": {t["id"] for t in SUPPLIER_TYPES}, "buyer": {t["id"] for t in BUYER_TYPES}}


def lookup_pincode(pin: str):
    if not PINCODE_RE.match(pin):
        return None
    if pin in _PINS:
        return (*_PINS[pin], "pincode")
    if pin[:3] in _PREFIXES:
        return (*_PREFIXES[pin[:3]], "prefix")
    return None


class OrgInput(BaseModel):
    name: str = ""
    org_type: str = ""
    contact_person: str = ""
    mobile: str = ""
    address: str = ""
    city: str = ""
    state: str = ""
    pincode: str = ""
    gstin: str = ""
    pan: str = ""
    materials: list[str] = []
    monthly_volume_value: Optional[float] = None
    monthly_volume_unit: Optional[str] = None


def _clean_mobile(raw: str) -> str:
    m = re.sub(r"[\s\-()]", "", raw)
    if m.startswith("+91"):
        m = m[3:]
    elif len(m) == 12 and m.startswith("91"):
        m = m[2:]
    elif len(m) == 11 and m.startswith("0"):
        m = m[1:]
    return m


def validate_org(kind: str, data: OrgInput) -> dict:
    errors: dict[str, str] = {}
    name_label = "Business name" if kind == "supplier" else "Company name"
    name = data.name.strip()
    if not 2 <= len(name) <= 120:
        errors["name"] = f"{name_label} is required."
    if data.org_type not in _TYPE_IDS[kind]:
        errors["org_type"] = f"Choose the {kind} type."
    contact = data.contact_person.strip()
    if not 2 <= len(contact) <= 80:
        errors["contact_person"] = "Contact person name is required."
    mobile = _clean_mobile(data.mobile)
    if not MOBILE_RE.match(mobile):
        errors["mobile"] = "Enter a 10-digit Indian mobile number starting with 6, 7, 8 or 9."
    address = data.address.strip()
    if not 5 <= len(address) <= 300:
        errors["address"] = "Enter the full address."
    city = data.city.strip()
    if not 2 <= len(city) <= 60:
        errors["city"] = "City is required."
    if data.state not in STATES:
        errors["state"] = "Choose a state from the list."
    pincode = data.pincode.strip()
    geo = None
    if not PINCODE_RE.match(pincode):
        errors["pincode"] = "Pincode must be 6 digits."
    else:
        geo = lookup_pincode(pincode)
        if not geo:
            errors["pincode"] = "We could not find this pincode in India. Please check it."
    gstin = re.sub(r"\s", "", data.gstin).upper()
    pan = re.sub(r"\s", "", data.pan).upper()
    gst_ok, pan_ok = bool(GSTIN_RE.match(gstin)), bool(PAN_RE.match(pan))
    if not gst_ok:
        errors["gstin"] = "GST number is not in the right format. It has 15 characters, like 07ABCDE1234F1Z5."
    if not pan_ok:
        errors["pan"] = "PAN is not in the right format. It has 10 characters, like ABCDE1234F."
    materials = list(dict.fromkeys(data.materials))
    if not materials or not set(materials) <= _BATTERY_IDS:
        errors["materials"] = "Choose at least one battery type."
    volume = None
    if kind == "buyer":
        if data.monthly_volume_value is None or not 0 < data.monthly_volume_value <= 10_000_000:
            errors["monthly_volume_value"] = "Enter your approximate monthly volume as a number above 0."
        if data.monthly_volume_unit not in ("tons", "units"):
            errors["monthly_volume_unit"] = "Choose tons or units."
        if "monthly_volume_value" not in errors and "monthly_volume_unit" not in errors:
            volume = MonthlyVolume(value=data.monthly_volume_value, unit=data.monthly_volume_unit)
    if errors:
        raise HTTPException(status_code=422, detail={"message": "Please fix the highlighted fields.", "fields": errors})
    return {
        "name": name, "org_type": data.org_type, "contact_person": contact, "mobile": mobile, "address": address,
        "city": city, "state": data.state, "pincode": pincode, "lat": geo[0], "lng": geo[1], "geo_precision": geo[2],
        "gstin": gstin, "pan": pan, "materials": materials, "monthly_volume": volume,
        "checks": Checks(gstin_format_ok=gst_ok, pan_format_ok=pan_ok, pan_matches_gstin=gstin[2:12] == pan, checked_at=utcnow()),
    }


def _own(org: Organisation) -> OwnOrgOut:
    return OwnOrgOut.model_validate(org.model_dump())


def make_org_router(kind: str) -> APIRouter:
    router = APIRouter(prefix=f"/{kind}", tags=[kind])
    role = require_role(kind)

    async def load(user: CurrentUser) -> Organisation:
        org = Organisation.from_mongo(await db.organisations.find_one({"user_id": user.id, "kind": kind}))
        if not org:
            raise HTTPException(status_code=404, detail="You have not registered yet.")
        return org

    @router.get("/organisation", response_model=OwnOrgOut, name=f"get_{kind}_organisation")
    async def get_org(user: CurrentUser = Depends(role)):
        return _own(await load(user))

    @router.post("/organisation", response_model=OwnOrgOut, status_code=201, name=f"register_{kind}")
    async def register(body: OrgInput, user: CurrentUser = Depends(role)):
        fields = validate_org(kind, body)
        now = utcnow()
        org = Organisation(kind=kind, user_id=user.id, email=user.email, status="pending", created_at=now, updated_at=now, **fields)
        try:
            res = await db.organisations.insert_one(org.to_mongo())
        except DuplicateKeyError:
            raise HTTPException(status_code=409, detail="You are already registered.")
        org.id = str(res.inserted_id)
        await record_status(org.id, None, "pending", user, "Registered")
        return _own(org)

    @router.put("/organisation", response_model=OwnOrgOut, name=f"update_{kind}_organisation")
    async def update(body: OrgInput, user: CurrentUser = Depends(role)):
        org = await load(user)
        fields = validate_org(kind, body)
        tax_changed = fields["gstin"] != org.gstin or fields["pan"] != org.pan
        new_status, reason = org.status, None
        if org.status == "rejected":
            new_status, reason = "pending", "Resubmitted after rejection"
        elif tax_changed and org.status != "pending":
            new_status, reason = "pending", "GST or PAN changed"
        elif kind == "buyer" and org.status != "pending" and (fields["pincode"] != org.pincode or fields["address"] != org.address):
            new_status, reason = "pending", "Plant or delivery location changed"
        updated = org.model_copy(update={**fields, "status": new_status, "updated_at": utcnow(),
                                         "rejection_reason": org.rejection_reason if new_status == "rejected" else None})
        await db.organisations.update_one({"_id": ObjectId(org.id)}, {"$set": updated.to_mongo()})
        if new_status != org.status:
            await record_status(org.id, org.status, new_status, user, reason)
        return _own(updated)

    return router


meta_router = APIRouter(prefix="/meta", tags=["meta"])


class PincodeCheckOut(BaseModel):
    valid: bool


@meta_router.get("/options")
async def options():
    return OPTIONS


@meta_router.get("/pincode/{pincode}", response_model=PincodeCheckOut)
async def check_pincode(pincode: str, _: CurrentUser = Depends(get_current_user)):
    return PincodeCheckOut(valid=lookup_pincode(pincode) is not None)
