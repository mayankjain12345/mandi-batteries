import asyncio
import io
import re
import secrets
import uuid
from datetime import datetime
from typing import Literal, Optional

from bson import ObjectId
from bson.errors import InvalidId
from fastapi import APIRouter, Depends, File, HTTPException, Query, Response, UploadFile
from PIL import Image, ImageOps
from pydantic import BaseModel
from pymongo import ReturnDocument

import storage
from auth import CurrentUser, get_current_user, require_role
from constants import BATTERY_TYPES, BUYER_TYPES, STATES, SUPPLIER_TYPES
from core import BaseDocument, Organisation, StatusHistory, db, utcnow
from orgs import lookup_pincode
from reference import REFERENCE

try:
    from pillow_heif import register_heif_opener
    register_heif_opener()
except Exception:
    pass

CONDITIONS = [
    {"id": "used", "label": "Used"},
    {"id": "damaged", "label": "Damaged"},
    {"id": "swollen", "label": "Swollen"},
    {"id": "end_of_life", "label": "End of life"},
    {"id": "factory_reject", "label": "Factory reject"},
]
LISTING_STATUSES = [
    {"id": "draft", "label": "Draft"},
    {"id": "in_review", "label": "In review"},
    {"id": "live", "label": "Live"},
    {"id": "reserved", "label": "Reserved"},
    {"id": "sold", "label": "Sold"},
    {"id": "rejected", "label": "Rejected"},
    {"id": "taken_down", "label": "Taken down"},
]
WEIGHT_UNITS = [{"id": "kg", "label": "kg"}, {"id": "tons", "label": "tons"}]
EXPECTED_PRICE_BASES = [
    {"id": "per_kg", "label": "per kg"}, {"id": "per_ton", "label": "per ton"},
    {"id": "per_unit", "label": "per unit"}, {"id": "total_lot", "label": "for the whole lot"},
]
RANGE_PRICE_BASES = EXPECTED_PRICE_BASES[:3]
LISTING_OPTIONS = {
    "conditions": CONDITIONS, "listing_statuses": LISTING_STATUSES, "weight_units": WEIGHT_UNITS,
    "expected_price_bases": EXPECTED_PRICE_BASES, "range_price_bases": RANGE_PRICE_BASES,
}

_BATTERY = {b["id"]: b["label"] for b in BATTERY_TYPES}
_CONDITION = {c["id"]: c["label"] for c in CONDITIONS}
_ORG_TYPE = {t["id"]: t["label"] for t in SUPPLIER_TYPES + BUYER_TYPES}
_STATUS_IDS = [s["id"] for s in LISTING_STATUSES]
MAX_PHOTOS = 8
MAX_UPLOAD_BYTES = 12 * 1024 * 1024
ListingStatus = Literal["draft", "in_review", "live", "reserved", "sold", "rejected", "taken_down"]


class SpecRow(BaseModel):
    label: str
    value: str


class Recoverable(BaseModel):
    material: str
    note: str = ""


class Pickup(BaseModel):
    same_as_registered: bool = True
    confirmed: bool = False
    address: str = ""
    city: str = ""
    state: str = ""
    pincode: str = ""
    lat: Optional[float] = None
    lng: Optional[float] = None
    geo_precision: Optional[str] = None


class Price(BaseModel):
    amount: float
    basis: str


class PriceRange(BaseModel):
    min: float
    max: float
    basis: str


class ListingPrivate(BaseModel):
    """Supplier + admin only. Never part of a buyer-facing model."""
    pickup: Pickup
    expected_price: Optional[Price] = None


class ListingPublicFields(BaseDocument):
    """Buyer-safe fields only: no supplier identity, location or expected price."""
    lot_id: str
    battery_type: Optional[str] = None
    category: Optional[str] = None
    brand: str = ""
    quantity_units: Optional[float] = None
    quantity_weight: Optional[float] = None
    weight_unit: Optional[str] = None
    voltage: str = ""
    capacity: str = ""
    condition: Optional[str] = None
    collection_note: str = ""
    source_type: str = ""
    title: str = ""
    extra_specifications: list[SpecRow] = []
    recoverable_materials: list[Recoverable] = []
    suitable_recycler: str = ""
    safety_notes: list[str] = []
    photo_ids: list[str] = []
    status: ListingStatus
    created_at: datetime
    updated_at: datetime


class Listing(ListingPublicFields):
    org_id: str
    supplier_user_id: str
    private: ListingPrivate
    indicative_price: Optional[PriceRange] = None
    rejection_reason: Optional[str] = None
    card_ready: bool = False
    skipped: list[str] = []
    submitted_at: Optional[datetime] = None
    deleted_at: Optional[datetime] = None
    is_sample: bool = False
    allocated_units: float = 0  # reserved for buyer requests; changed only in alloc.py
    allocated_kg: float = 0
    hide_source: bool = False


class PublicListingOut(ListingPublicFields):
    """For buyers in a later phase. Not returned by any endpoint yet."""
    specifications: list[SpecRow] = []
    indicative_price: Optional[PriceRange] = None


class PublicHistoryOut(BaseModel):
    """Buyer-safe status history for a later phase."""
    to_status: str
    at: datetime


class SupplierListingOut(ListingPublicFields):
    specifications: list[SpecRow] = []
    remaining_units: Optional[float] = None
    remaining_weight: Optional[float] = None
    private: ListingPrivate
    rejection_reason: Optional[str] = None
    card_ready: bool = False
    submitted_at: Optional[datetime] = None


class SupplierHistoryOut(BaseModel):
    id: str
    from_status: Optional[str] = None
    to_status: str
    reason: Optional[str] = None
    by: Literal["you", "r9"]
    at: datetime


class SupplierSummary(BaseModel):
    id: str
    name: str
    status: str
    city: str
    org_type: str


class AdminListingOut(Listing):
    specifications: list[SpecRow] = []
    remaining_units: Optional[float] = None
    remaining_weight: Optional[float] = None
    supplier: Optional[SupplierSummary] = None


class ListingInput(BaseModel):
    battery_type: Optional[str] = None
    brand: Optional[str] = None
    quantity_units: Optional[float] = None
    quantity_weight: Optional[float] = None
    weight_unit: Optional[str] = None
    voltage: Optional[str] = None
    capacity: Optional[str] = None
    condition: Optional[str] = None
    collection_note: Optional[str] = None
    title: Optional[str] = None
    extra_specifications: Optional[list[SpecRow]] = None
    recoverable_materials: Optional[list[Recoverable]] = None
    suitable_recycler: Optional[str] = None
    safety_notes: Optional[list[str]] = None
    pickup_same_as_registered: Optional[bool] = None
    pickup_address: Optional[str] = None
    pickup_city: Optional[str] = None
    pickup_state: Optional[str] = None
    pickup_pincode: Optional[str] = None
    expected_price_amount: Optional[float] = None
    expected_price_basis: Optional[str] = None


class AdminListingInput(ListingInput):
    indicative_min: Optional[float] = None
    indicative_max: Optional[float] = None
    indicative_basis: Optional[str] = None


def used_fraction(l) -> float:
    """Share of the lot already reserved for buyer requests (0 to 1)."""
    kg = (l.quantity_weight or 0) * (1000 if l.weight_unit == "tons" else 1)
    used = (l.allocated_units / l.quantity_units if l.quantity_units else 0) + (l.allocated_kg / kg if kg else 0)
    return min(1.0, max(0.0, used))


def remaining(l) -> dict:
    """Quantity still free. This is what buyers, the public and the supplier see for a live lot."""
    keep = 1 - used_fraction(l) if l.status in ("live", "reserved") else 1
    return {"remaining_units": round(l.quantity_units * keep) if l.quantity_units else None,
            "remaining_weight": round(l.quantity_weight * keep, 3) if l.quantity_weight else None}


def _not_reserved(l, what: str) -> None:
    if l.allocated_units or l.allocated_kg:
        raise HTTPException(status_code=409, detail=f"Part of this lot is reserved through R9, so it cannot be {what} now. Please contact R9.")


def category_of(battery_type: str) -> str:
    for prefix in ("lead_acid", "li_ion"):
        if battery_type.startswith(prefix):
            return prefix
    return battery_type


def quantity_text(l: ListingPublicFields) -> str:
    parts = []
    if l.quantity_units:
        parts.append(f"{l.quantity_units:g} {'unit' if l.quantity_units == 1 else 'units'}")
    if l.quantity_weight:
        unit = "ton" if l.weight_unit == "tons" and l.quantity_weight == 1 else l.weight_unit or ""
        parts.append(f"{l.quantity_weight:g} {unit}".strip())
    return ", ".join(parts)


def build_specs(l: ListingPublicFields) -> list[SpecRow]:
    rows = [
        ("Battery type", _BATTERY.get(l.battery_type, "")), ("Brand / OEM", l.brand), ("Quantity", quantity_text(l)),
        ("Voltage", l.voltage), ("Capacity", l.capacity), ("Condition", _CONDITION.get(l.condition, "")),
        ("Source", _ORG_TYPE.get(l.source_type, "")), ("How it was collected", l.collection_note),
    ]
    return [SpecRow(label=k, value=v) for k, v in rows if v] + l.extra_specifications


def pickup_from_org(org: Organisation, confirmed: bool) -> Pickup:
    return Pickup(same_as_registered=True, confirmed=confirmed, address=org.address, city=org.city, state=org.state,
                  pincode=org.pincode, lat=org.lat, lng=org.lng, geo_precision=org.geo_precision)


_STANDARD_LABELS = {"battery type", "type", "brand", "brand / oem", "oem", "quantity", "voltage", "capacity", "condition"}
_PRIVATE_WORDS = ("source", "collect", "supplier", "seller", "dealer", "location", "address", "pincode", "pin code", "city", "pickup", "price", "rate", "phone", "mobile", "contact")


def _reserved_label(label: str) -> bool:
    """Extra spec rows may not repeat standard rows or carry supplier, location or price details."""
    low = label.strip().lower()
    return low in _STANDARD_LABELS or any(w in low for w in _PRIVATE_WORDS)


def _number(d: dict, key: str, errors: dict):
    v = d[key]
    if v in (None, "", 0):
        return None
    if isinstance(v, (int, float)) and not isinstance(v, bool) and 0 < v <= 1e9:
        return float(v)
    errors[key] = "Enter a number above 0."
    return None


def apply_fields(l: Listing, org: Organisation, d: dict, admin: bool = False) -> dict[str, str]:
    """Apply the keys present in d to the listing. Returns field errors; invalid values are not applied."""
    e: dict[str, str] = {}
    if "battery_type" in d:
        v = d["battery_type"]
        if v in _BATTERY:
            l.battery_type, l.category = v, category_of(v)
        elif not v:
            l.battery_type, l.category = None, None
        else:
            e["battery_type"] = "Choose a battery type from the list."
    for key, limit in (("brand", 80), ("voltage", 40), ("capacity", 40), ("collection_note", 300), ("title", 140), ("suitable_recycler", 400)):
        if key in d:
            setattr(l, key, str(d[key] or "").strip()[:limit])
    for key in ("quantity_units", "quantity_weight"):
        if key in d:
            errs: dict = {}
            val = _number(d, key, errs)
            e.update(errs)
            if key not in errs:
                setattr(l, key, val)
    if "weight_unit" in d:
        if d["weight_unit"] in ("kg", "tons"):
            l.weight_unit = d["weight_unit"]
        elif d["weight_unit"]:
            e["weight_unit"] = "Choose kg or tons."
    if l.quantity_weight and not l.weight_unit:
        e["weight_unit"] = "Choose kg or tons for the weight."
    if "condition" in d:
        if d["condition"] in _CONDITION:
            l.condition = d["condition"]
        elif not d["condition"]:
            l.condition = None
        else:
            e["condition"] = "Choose a condition from the list."
    if d.get("extra_specifications") is not None:
        rows = [SpecRow.model_validate(r) for r in d["extra_specifications"]][:15]
        l.extra_specifications = [SpecRow(label=r.label.strip()[:60], value=r.value.strip()[:160]) for r in rows
                                  if r.label.strip() and r.value.strip() and not _reserved_label(r.label)]
    if d.get("recoverable_materials") is not None:
        rows = [Recoverable.model_validate(r) for r in d["recoverable_materials"]][:12]
        l.recoverable_materials = [Recoverable(material=r.material.strip()[:60], note=r.note.strip()[:240]) for r in rows if r.material.strip()]
    if d.get("safety_notes") is not None:
        l.safety_notes = [str(s).strip()[:400] for s in d["safety_notes"] if str(s).strip()][:12]

    pickup_keys = ("pickup_address", "pickup_city", "pickup_state", "pickup_pincode")
    if d.get("pickup_same_as_registered") is True:
        l.private.pickup = pickup_from_org(org, confirmed=True)
    elif d.get("pickup_same_as_registered") is False or any(d.get(k) for k in pickup_keys):
        p = Pickup(same_as_registered=False) if l.private.pickup.same_as_registered else l.private.pickup.model_copy()
        for k in pickup_keys:
            if d.get(k) is not None:
                setattr(p, k[7:], str(d[k]).strip()[:300])
        pe: dict[str, str] = {}
        if len(p.address) < 5:
            pe["pickup_address"] = "Enter the full pickup address."
        if len(p.city) < 2:
            pe["pickup_city"] = "Pickup city is required."
        if p.state not in STATES:
            pe["pickup_state"] = "Choose the pickup state from the list."
        geo = lookup_pincode(p.pincode)
        if not geo:
            pe["pickup_pincode"] = "We could not find this pincode in India. Please check it."
        p.confirmed = not pe
        p.lat, p.lng, p.geo_precision = geo if geo else (None, None, None)
        l.private.pickup = p
        e.update(pe)

    if "expected_price_amount" in d:
        errs = {}
        amount = _number(d, "expected_price_amount", errs)
        e.update(errs)
        if not errs:
            if amount is None:
                l.private.expected_price = None
            else:
                basis = d.get("expected_price_basis") or (l.private.expected_price.basis if l.private.expected_price else None)
                if basis not in {b["id"] for b in EXPECTED_PRICE_BASES}:
                    e["expected_price_basis"] = "Say whether the price is per kg, per ton, per unit or for the whole lot."
                else:
                    l.private.expected_price = Price(amount=amount, basis=basis)

    if admin and ("indicative_min" in d or "indicative_max" in d):
        errs = {}
        lo = _number(d, "indicative_min", errs) if "indicative_min" in d else None
        hi = _number(d, "indicative_max", errs) if "indicative_max" in d else None
        e.update(errs)
        if not errs:
            if lo is None and hi is None:
                l.indicative_price = None
            elif lo is None or hi is None or hi < lo:
                e["indicative_max"] = "Enter both a minimum and a maximum, with the maximum not below the minimum."
            elif d.get("indicative_basis") not in {b["id"] for b in RANGE_PRICE_BASES}:
                e["indicative_basis"] = "Choose per kg, per ton or per unit."
            else:
                l.indicative_price = PriceRange(min=lo, max=hi, basis=d["indicative_basis"])
    return e


def missing_for_submit(l: Listing) -> dict[str, str]:
    m = {}
    if not l.battery_type:
        m["battery_type"] = "Choose the battery type."
    if not l.condition:
        m["condition"] = "Choose the condition."
    if not l.quantity_units and not l.quantity_weight:
        m["quantity_units"] = "Enter the quantity in units or weight (or both)."
    p = l.private.pickup
    if not (p.address and p.city and p.state in STATES and p.lat is not None):
        m["pickup_address"] = "Enter a valid pickup location."
    if not l.photo_ids:
        m["photos"] = "Add at least one photo of the batteries before you submit."
    return m


def fill_card_defaults(l: Listing) -> None:
    ref = REFERENCE[l.battery_type]
    if not l.title.strip():
        l.title = f"{_CONDITION[l.condition]} {_BATTERY[l.battery_type].replace(': ', ' ').lower()} batteries, {quantity_text(l)}"[:140]
    if not l.recoverable_materials:
        l.recoverable_materials = [Recoverable(**r) for r in ref["recoverable"]]
    if not l.suitable_recycler:
        l.suitable_recycler = ref["recycler"]
    if not l.safety_notes:
        l.safety_notes = list(ref["safety"])


def _oid(value: str) -> ObjectId:
    try:
        return ObjectId(value)
    except (InvalidId, TypeError):
        raise HTTPException(status_code=404, detail="Listing not found.")


async def save_listing(l: Listing) -> None:
    l.updated_at = utcnow()
    doc = {k: v for k, v in l.to_mongo().items() if k not in ("allocated_units", "allocated_kg")}  # owned by alloc.py
    await db.listings.update_one({"_id": ObjectId(l.id)}, {"$set": doc})


async def record_listing_status(l: Listing, from_status, to_status: str, actor: CurrentUser,
                                reason: Optional[str] = None, internal_note: Optional[str] = None) -> None:
    entry = StatusHistory(entity_type="listing", entity_id=l.id, from_status=from_status, to_status=to_status, reason=reason,
                          internal_note=internal_note, actor_user_id=actor.id, actor_email=actor.email, actor_role=actor.role or "", at=utcnow())
    await db.status_history.insert_one(entry.to_mongo())


async def listing_history(listing_id: str) -> list[StatusHistory]:
    docs = await db.status_history.find({"entity_type": "listing", "entity_id": listing_id}).sort("at", -1).to_list(300)
    return [StatusHistory.from_mongo(d) for d in docs]


def supplier_out(l: Listing) -> SupplierListingOut:
    return SupplierListingOut.model_validate({**l.model_dump(), "specifications": build_specs(l), **remaining(l)})


# Suppliers are told a lot is reserved or sold through R9, never that a buyer or a request is behind it.
_SUPPLIER_REASON = {
    "Reserved for a buyer request": "Reserved through R9",
    "Part of this lot reserved for a buyer request": "Part of this lot reserved through R9",
}


def _supplier_history(items: list[StatusHistory]) -> list[SupplierHistoryOut]:
    return [SupplierHistoryOut(id=h.id, from_status=h.from_status, to_status=h.to_status, reason=_SUPPLIER_REASON.get(h.reason, h.reason),
                               by="you" if h.actor_role == "supplier" else "r9", at=h.at) for h in items]


async def supplier_ctx(user: CurrentUser = Depends(require_role("supplier"))) -> tuple[CurrentUser, Organisation]:
    org = Organisation.from_mongo(await db.organisations.find_one({"user_id": user.id, "kind": "supplier"}))
    if not org:
        raise HTTPException(status_code=403, detail="Please complete your registration first.")
    return user, org


async def load_own_listing(listing_id: str, org: Organisation) -> Listing:
    l = Listing.from_mongo(await db.listings.find_one({"_id": _oid(listing_id), "org_id": org.id, "deleted_at": None}))
    if not l:
        raise HTTPException(status_code=404, detail="Listing not found.")
    return l


def _field_error(errors: dict, message: str = "Please fix the highlighted fields."):
    raise HTTPException(status_code=422, detail={"message": message, "fields": errors})


# ---------- photos ----------

def _process_image(data: bytes) -> tuple[bytes, int, int]:
    """Re-encode as JPEG from raw pixels only, so EXIF / GPS and all other metadata are dropped."""
    img = Image.open(io.BytesIO(data))
    img.seek(0)
    img = ImageOps.exif_transpose(img).convert("RGB")
    img.thumbnail((1600, 1600))
    clean = Image.new("RGB", img.size)
    clean.paste(img)
    out = io.BytesIO()
    clean.save(out, format="JPEG", quality=85, optimize=True)
    return out.getvalue(), clean.width, clean.height


async def add_photo(l: Listing, user: CurrentUser, file: UploadFile) -> str:
    if len(l.photo_ids) >= MAX_PHOTOS:
        raise HTTPException(status_code=400, detail=f"A listing can have up to {MAX_PHOTOS} photos. Remove one to add another.")
    data = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="This photo is too large. The limit is 12 MB.")
    try:
        jpeg, width, height = await asyncio.to_thread(_process_image, data)
    except Exception:
        raise HTTPException(status_code=400, detail="This file is not a photo we can read. Please use a JPG or PNG image.")
    try:
        result = await storage.put_object(f"{storage.APP_NAME}/listing-photos/{uuid.uuid4().hex}.jpg", jpeg, "image/jpeg")
    except Exception:
        raise HTTPException(status_code=502, detail="We could not save the photo. Please try again.")
    photo_id = secrets.token_urlsafe(16)
    await db.listing_photos.insert_one({
        "photo_id": photo_id, "listing_id": l.id, "org_id": l.org_id, "storage_path": result["path"], "size": len(jpeg),
        "width": width, "height": height, "is_deleted": False, "uploaded_by_user_id": user.id, "created_at": utcnow(),
    })
    pushed = await db.listings.update_one(
        {"_id": ObjectId(l.id), f"photo_ids.{MAX_PHOTOS - 1}": {"$exists": False}},
        {"$push": {"photo_ids": photo_id}, "$set": {"updated_at": utcnow()}})
    if not pushed.modified_count:
        await db.listing_photos.update_one({"photo_id": photo_id}, {"$set": {"is_deleted": True}})
        raise HTTPException(status_code=400, detail=f"A listing can have up to {MAX_PHOTOS} photos. Remove one to add another.")
    return photo_id


async def remove_photo(l: Listing, photo_id: str, user: CurrentUser) -> None:
    if photo_id not in l.photo_ids:
        raise HTTPException(status_code=404, detail="Photo not found.")
    await db.listing_photos.update_one({"photo_id": photo_id, "listing_id": l.id},
                                       {"$set": {"is_deleted": True, "deleted_at": utcnow(), "deleted_by_role": user.role}})
    await db.listings.update_one({"_id": ObjectId(l.id)}, {"$pull": {"photo_ids": photo_id}, "$set": {"updated_at": utcnow()}})


photos_router = APIRouter(prefix="/photos", tags=["photos"])


@photos_router.get("/{photo_id}", response_class=Response, responses={200: {"content": {"image/jpeg": {}}}})
async def get_photo(photo_id: str, user: CurrentUser = Depends(get_current_user)):
    photo = await db.listing_photos.find_one({"photo_id": photo_id, "is_deleted": False})
    if user.role == "supplier":
        org = await db.organisations.find_one({"user_id": user.id, "kind": "supplier"}, {"_id": 1})
        if not photo or not org or photo["org_id"] != str(org["_id"]):
            raise HTTPException(status_code=404, detail="Photo not found.")
    elif user.role != "admin":
        raise HTTPException(status_code=403, detail="You do not have access to this photo.")
    if not photo:
        raise HTTPException(status_code=404, detail="Photo not found.")
    try:
        data = await storage.get_object(photo["storage_path"])
    except Exception:
        raise HTTPException(status_code=502, detail="We could not load the photo. Please try again.")
    return Response(content=data, media_type="image/jpeg", headers={"Cache-Control": "private, max-age=3600"})


# ---------- supplier ----------

supplier_router = APIRouter(prefix="/supplier/listings", tags=["supplier listings"])


class SupplierListOut(BaseModel):
    items: list[SupplierListingOut]
    counts: dict[str, int]


class SupplierDetailOut(BaseModel):
    listing: SupplierListingOut
    history: list[SupplierHistoryOut]


class PhotoOut(BaseModel):
    photo_id: str
    photo_ids: list[str]


async def next_lot_id() -> str:
    counter = await db.counters.find_one_and_update({"_id": "lot_id"}, {"$inc": {"seq": 1}}, upsert=True, return_document=ReturnDocument.AFTER)
    return f"R9-BAT-{counter['seq']:06d}"


@supplier_router.get("", response_model=SupplierListOut)
async def my_listings(status: Optional[ListingStatus] = None, ctx=Depends(supplier_ctx)):
    _, org = ctx
    base = {"org_id": org.id, "deleted_at": None}
    counts = {s: 0 for s in _STATUS_IDS}
    async for row in db.listings.aggregate([{"$match": base}, {"$group": {"_id": "$status", "n": {"$sum": 1}}}]):
        counts[row["_id"]] = row["n"]
    docs = await db.listings.find({**base, **({"status": status} if status else {})}).sort("updated_at", -1).to_list(300)
    return SupplierListOut(items=[supplier_out(Listing.from_mongo(d)) for d in docs], counts=counts)


@supplier_router.post("", response_model=SupplierListingOut, status_code=201)
async def create_listing(ctx=Depends(supplier_ctx)):
    user, org = ctx
    now = utcnow()
    l = Listing(lot_id=await next_lot_id(), org_id=org.id, supplier_user_id=user.id, source_type=org.org_type, status="draft",
                private=ListingPrivate(pickup=pickup_from_org(org, confirmed=False)), created_at=now, updated_at=now)
    res = await db.listings.insert_one(l.to_mongo())
    l.id = str(res.inserted_id)
    await db.assistant_conversations.insert_one({"listing_id": l.id, "org_id": org.id, "llm_messages": [], "display": [],
                                                 "pending": None, "busy_at": None, "created_at": now, "updated_at": now})
    await record_listing_status(l, None, "draft", user, "Draft created")
    return supplier_out(l)


@supplier_router.get("/{listing_id}", response_model=SupplierDetailOut)
async def get_listing(listing_id: str, ctx=Depends(supplier_ctx)):
    l = await load_own_listing(listing_id, ctx[1])
    return SupplierDetailOut(listing=supplier_out(l), history=_supplier_history(await listing_history(l.id)))


@supplier_router.put("/{listing_id}", response_model=SupplierListingOut)
async def update_listing(listing_id: str, body: ListingInput, ctx=Depends(supplier_ctx)):
    user, org = ctx
    l = await load_own_listing(listing_id, org)
    if l.status not in ("draft", "rejected", "in_review", "live", "taken_down"):
        raise HTTPException(status_code=409, detail="This listing cannot be edited now.")
    _not_reserved(l, "edited")
    errors = apply_fields(l, org, body.model_dump(exclude_unset=True))
    if l.status in ("in_review", "live"):
        errors = {**missing_for_submit(l), **errors}
    if errors:
        _field_error(errors)
    old = l.status
    if old == "live":
        l.status = "in_review"
        l.submitted_at = utcnow()
    await save_listing(l)
    if old == "live":
        await record_listing_status(l, old, "in_review", user, "Edited by supplier, sent back for review")
    return supplier_out(l)


@supplier_router.post("/{listing_id}/submit", response_model=SupplierListingOut)
async def submit_listing(listing_id: str, ctx=Depends(supplier_ctx)):
    user, org = ctx
    l = await load_own_listing(listing_id, org)
    if l.status not in ("draft", "rejected", "taken_down"):
        raise HTTPException(status_code=409, detail="This listing has already been submitted.")
    if l.private.pickup.same_as_registered:
        l.private.pickup = pickup_from_org(org, confirmed=True)
    missing = missing_for_submit(l)
    if missing:
        _field_error(missing, "Some details are missing. " + " ".join(missing.values()))
    fill_card_defaults(l)
    old, l.status, l.rejection_reason, l.submitted_at = l.status, "in_review", None, utcnow()
    await save_listing(l)
    await record_listing_status(l, old, "in_review", user, "Submitted for review" if old == "draft" else "Resubmitted for review")
    return supplier_out(l)


@supplier_router.post("/{listing_id}/take-down", response_model=SupplierListingOut)
async def supplier_take_down(listing_id: str, ctx=Depends(supplier_ctx)):
    user, org = ctx
    l = await load_own_listing(listing_id, org)
    if l.status != "live":
        raise HTTPException(status_code=409, detail="Only a live listing can be marked as no longer available.")
    _not_reserved(l, "taken down")
    l.status = "taken_down"
    await save_listing(l)
    await record_listing_status(l, "live", "taken_down", user, "Marked as no longer available by supplier")
    return supplier_out(l)


@supplier_router.delete("/{listing_id}")
async def delete_draft(listing_id: str, ctx=Depends(supplier_ctx)):
    l = await load_own_listing(listing_id, ctx[1])
    if l.status != "draft":
        raise HTTPException(status_code=409, detail="Only drafts can be deleted.")
    await db.listings.update_one({"_id": ObjectId(l.id)}, {"$set": {"deleted_at": utcnow()}})
    return {"ok": True}


def _photo_editable(l: Listing) -> None:
    if l.status not in ("draft", "rejected", "in_review", "taken_down"):
        raise HTTPException(status_code=409, detail="Photos cannot be changed on this listing now.")


@supplier_router.post("/{listing_id}/photos", response_model=PhotoOut, status_code=201)
async def upload_photo(listing_id: str, file: UploadFile = File(...), ctx=Depends(supplier_ctx)):
    user, org = ctx
    l = await load_own_listing(listing_id, org)
    _photo_editable(l)
    photo_id = await add_photo(l, user, file)
    return PhotoOut(photo_id=photo_id, photo_ids=l.photo_ids + [photo_id])


@supplier_router.delete("/{listing_id}/photos/{photo_id}", response_model=PhotoOut)
async def delete_photo(listing_id: str, photo_id: str, ctx=Depends(supplier_ctx)):
    user, org = ctx
    l = await load_own_listing(listing_id, org)
    _photo_editable(l)
    if l.status == "in_review" and len(l.photo_ids) <= 1:
        raise HTTPException(status_code=400, detail="A listing in review needs at least one photo. Add another photo first.")
    await remove_photo(l, photo_id, user)
    return PhotoOut(photo_id=photo_id, photo_ids=[p for p in l.photo_ids if p != photo_id])


# ---------- admin ----------

admin_router = APIRouter(prefix="/admin/listings", tags=["admin listings"], dependencies=[Depends(require_role("admin"))])
_admin = require_role("admin")

ACTIONS = {
    "approve": (("in_review",), "live"),
    "reject": (("in_review",), "rejected"),
    "take_down": (("live", "reserved"), "taken_down"),
    "reserve": (("live",), "reserved"),
    "sold": (("live", "reserved"), "sold"),
    "relist": (("reserved", "sold", "taken_down"), "live"),
}


class AdminListOut(BaseModel):
    items: list[AdminListingOut]
    total: int


class AdminDetailOut(BaseModel):
    listing: AdminListingOut
    history: list[StatusHistory]


class StatusActionIn(BaseModel):
    action: Literal["approve", "reject", "take_down", "reserve", "sold", "relist"]
    reason: Optional[str] = None
    internal_note: Optional[str] = None


async def admin_out(listings: list[Listing]) -> list[AdminListingOut]:
    ids = list({ObjectId(l.org_id) for l in listings})
    orgs = {str(o["_id"]): o async for o in db.organisations.find({"_id": {"$in": ids}})}
    out = []
    for l in listings:
        o = orgs.get(l.org_id)
        summary = SupplierSummary(id=l.org_id, name=o["name"], status=o["status"], city=o["city"], org_type=o["org_type"]) if o else None
        out.append(AdminListingOut.model_validate({**l.model_dump(), "specifications": build_specs(l), "supplier": summary, **remaining(l)}))
    return out


async def _admin_load(listing_id: str) -> Listing:
    l = Listing.from_mongo(await db.listings.find_one({"_id": _oid(listing_id), "deleted_at": None}))
    if not l:
        raise HTTPException(status_code=404, detail="Listing not found.")
    return l


async def _admin_detail(l: Listing) -> AdminDetailOut:
    return AdminDetailOut(listing=(await admin_out([l]))[0], history=await listing_history(l.id))


@admin_router.get("", response_model=AdminListOut)
async def admin_list(
    status: Optional[ListingStatus] = None, battery_type: Optional[str] = None, org_id: Optional[str] = None,
    city: Optional[str] = None, q: Optional[str] = None, oldest_first: bool = False, sample: Optional[bool] = None,
    limit: int = Query(100, ge=1, le=300), skip: int = Query(0, ge=0),
):
    query: dict = {"deleted_at": None}
    if status:
        query["status"] = status
    else:
        query["status"] = {"$ne": "draft"}
    if sample is not None:
        query["is_sample"] = True if sample else {"$ne": True}
    if battery_type:
        query["battery_type"] = battery_type
    if org_id:
        query["org_id"] = org_id
    if city and city.strip():
        query["private.pickup.city"] = {"$regex": re.escape(city.strip()), "$options": "i"}
    if q and q.strip():
        rx = {"$regex": re.escape(q.strip()), "$options": "i"}
        org_ids = [str(o["_id"]) async for o in db.organisations.find({"kind": "supplier", "name": rx}, {"_id": 1}).limit(200)]
        query["$or"] = [{"lot_id": rx}, {"title": rx}, {"brand": rx}, {"org_id": {"$in": org_ids}}]
    total = await db.listings.count_documents(query)
    sort = [("submitted_at", 1)] if oldest_first else [("updated_at", -1)]
    docs = await db.listings.find(query).sort(sort).skip(skip).limit(limit).to_list(limit)
    return AdminListOut(items=await admin_out([Listing.from_mongo(d) for d in docs]), total=total)


@admin_router.get("/{listing_id}", response_model=AdminDetailOut)
async def admin_get(listing_id: str):
    return await _admin_detail(await _admin_load(listing_id))


@admin_router.put("/{listing_id}", response_model=AdminDetailOut)
async def admin_update(listing_id: str, body: AdminListingInput):
    l = await _admin_load(listing_id)
    org = Organisation.from_mongo(await db.organisations.find_one({"_id": ObjectId(l.org_id)}))
    before = (l.quantity_units, l.quantity_weight, l.weight_unit)
    errors = apply_fields(l, org, body.model_dump(exclude_unset=True), admin=True)
    if errors:
        _field_error(errors)
    if (l.allocated_units or l.allocated_kg) and before != (l.quantity_units, l.quantity_weight, l.weight_unit):
        raise HTTPException(status_code=409, detail="This lot has quantity allocated to a buyer request. Release the allocation before changing the quantity.")
    await save_listing(l)
    return await _admin_detail(l)


@admin_router.delete("/{listing_id}/photos/{photo_id}", response_model=AdminDetailOut)
async def admin_remove_photo(listing_id: str, photo_id: str, user: CurrentUser = Depends(_admin)):
    l = await _admin_load(listing_id)
    if l.status in ("in_review", "live", "reserved") and photo_id in l.photo_ids and len(l.photo_ids) <= 1:
        raise HTTPException(status_code=400, detail="This is the only photo. A listing that is in review or live needs at least one photo. Reject or take down the listing instead.")
    await remove_photo(l, photo_id, user)
    return await _admin_detail(await _admin_load(listing_id))


@admin_router.post("/{listing_id}/status", response_model=AdminDetailOut)
async def admin_status(listing_id: str, body: StatusActionIn, user: CurrentUser = Depends(_admin)):
    l = await _admin_load(listing_id)
    allowed_from, target = ACTIONS[body.action]
    if l.status not in allowed_from:
        raise HTTPException(status_code=409, detail=f"This action is not possible while the listing is {l.status.replace('_', ' ')}.")
    if l.allocated_units or l.allocated_kg:
        raise HTTPException(status_code=409, detail="This lot has quantity allocated to a buyer request. Release the allocation on the request first.")
    reason = (body.reason or "").strip()[:1000] or None
    if body.action in ("reject", "take_down") and (not reason or len(reason) < 3):
        raise HTTPException(status_code=422, detail="Please write a reason. The supplier will see it.")
    if target == "live":
        org = await db.organisations.find_one({"_id": ObjectId(l.org_id)}, {"status": 1})
        if not org or org["status"] != "verified":
            raise HTTPException(status_code=409, detail="This supplier is not verified yet. Verify the supplier first, then this listing can go live.")
    updated = await db.listings.find_one_and_update(
        {"_id": ObjectId(l.id), "status": l.status},
        {"$set": {"status": target, "rejection_reason": reason if target in ("rejected", "taken_down") else None, "updated_at": utcnow()}},
        return_document=ReturnDocument.AFTER)
    if not updated:
        raise HTTPException(status_code=409, detail="This listing was just changed by someone else. Please reload.")
    await record_listing_status(l, l.status, target, user, reason, (body.internal_note or "").strip()[:1000] or None)
    return await _admin_detail(Listing.from_mongo(updated))
