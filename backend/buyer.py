"""Buyer side: live stock with distance bands, requests to R9, posted requirements. Admin gets read-only views."""
import math
import re
from datetime import date, datetime
from typing import Literal, Optional

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, model_validator
from pymongo import ReturnDocument

from auth import CurrentUser, require_role
from constants import BATTERY_TYPES, STATES
from core import BaseDocument, Organisation, StatusHistory, db, utcnow
import alloc
from listings import Listing, PriceRange, _oid, remaining
from orgs import lookup_pincode
from public import PublicLotOut, PublicStockCard, _card_fields, _public_specs

BANDS = [(25, "within_25", "Within 25 km"), (50, "within_50", "Within 50 km"), (100, "within_100", "Within 100 km"),
         (200, "within_200", "Within 200 km"), (500, "within_500", "Within 500 km"), (math.inf, "over_500", "Over 500 km")]
_BAND_RANK = {b[1]: i for i, b in enumerate(BANDS)}
CATEGORIES = [{"id": "lead_acid", "label": "Lead-acid"}, {"id": "li_ion", "label": "Lithium-ion"},
              {"id": "nickel_based", "label": "Nickel-based"}, {"id": "other", "label": "Other"}]
TIMELINES = [{"id": "within_1_week", "label": "Within 1 week"}, {"id": "within_2_weeks", "label": "Within 2 weeks"},
             {"id": "within_1_month", "label": "Within 1 month"}, {"id": "flexible", "label": "Flexible"}, {"id": "by_date", "label": "By a date"}]
REQUEST_STATUSES = [{"id": "new", "label": "New"}, {"id": "matching", "label": "Matching"}, {"id": "offer_sent", "label": "Offer sent"},
                    {"id": "confirmed", "label": "Confirmed"}, {"id": "closed", "label": "Closed"}, {"id": "cancelled", "label": "Cancelled"}]
REQUIREMENT_STATUSES = [{"id": "open", "label": "Open"}, {"id": "sourcing", "label": "Sourcing"}, {"id": "fulfilled", "label": "Fulfilled"}, {"id": "closed", "label": "Closed"}]
REQUIREMENT_UNITS = [{"id": "tons", "label": "tons"}, {"id": "kg", "label": "kg"}, {"id": "units", "label": "units"}]
FREQUENCIES = [{"id": "one_time", "label": "One time"}, {"id": "per_month", "label": "Every month"}]
BUYER_OPTIONS = {
    "distance_bands": [{"id": b[1], "label": b[2]} for b in BANDS], "battery_categories": CATEGORIES, "timelines": TIMELINES,
    "request_statuses": REQUEST_STATUSES, "requirement_statuses": REQUIREMENT_STATUSES, "requirement_units": REQUIREMENT_UNITS,
    "requirement_frequencies": FREQUENCIES,
}
_BATTERY_IDS = {b["id"] for b in BATTERY_TYPES}
_TIMELINE_IDS = {t["id"] for t in TIMELINES}
# What a buyer reads for each step. No names, no internal notes.
_REQUEST_WORDS = {"new": "Received", "matching": "Finding stock", "offer_sent": "Offer sent", "confirmed": "Confirmed", "closed": "Closed", "cancelled": "Cancelled"}
_REQUIREMENT_WORDS = {"open": "Received", "sourcing": "R9 is sourcing this", "fulfilled": "Fulfilled", "closed": "Closed"}
_LOT_WORDS = {"in_review": "Being checked by R9", "live": "Live on R9", "reserved": "Reserved", "sold": "Sold", "taken_down": "Taken off R9"}
# Fixed generic labels only. OEM is never shown: with a brand it would point to the supplier. Admin can hide it per lot.
_GENERIC_SOURCE = {"scrap_dealer": "Scrap trade", "collector": "Collection network", "aggregator": "Collection network", "oem": ""}

router = APIRouter(prefix="/buyer", tags=["buyer"])


# ---------- models ----------

class Delivery(BaseModel):
    same_as_registered: bool = True
    address: str
    city: str
    state: str
    pincode: str
    lat: float
    lng: float


class DeliveryOut(BaseModel):
    same_as_registered: bool
    address: str
    city: str
    state: str
    pincode: str


class RequestFields(BaseDocument):
    request_id: str
    lot_id: str
    lot_title: str
    battery_type: Optional[str] = None
    quantity_units: Optional[float] = None
    quantity_weight: Optional[float] = None
    weight_unit: Optional[str] = None
    timeline: str
    needed_by: Optional[str] = None
    notes: str = ""
    status: Literal["new", "matching", "offer_sent", "confirmed", "closed", "cancelled"]
    closed_reason: Optional[str] = None
    buyer_message: str = ""

    @model_validator(mode="before")
    @classmethod
    def _old_cancelled(cls, d):
        if isinstance(d, dict) and d.get("status") == "closed" and d.get("closed_reason") == "cancelled_by_buyer":
            d = {**d, "status": "cancelled"}
        return d
    created_at: datetime
    updated_at: datetime


class BuyerRequest(RequestFields):
    buyer_org_id: str
    buyer_user_id: str
    listing_id: str
    delivery: Delivery
    is_sample: bool = False


class RequirementFields(BaseDocument):
    requirement_id: str
    battery_type: str
    quantity: float
    unit: str
    frequency: str
    timeline: str
    needed_by: Optional[str] = None
    notes: str = ""
    status: Literal["open", "sourcing", "fulfilled", "closed"]
    created_at: datetime
    updated_at: datetime


class Requirement(RequirementFields):
    buyer_org_id: str
    buyer_user_id: str
    delivery: Delivery
    is_sample: bool = False


class TimelineStep(BaseModel):
    status: str
    label: str
    at: datetime


class BuyerRequestOut(RequestFields):
    delivery: DeliveryOut
    status_label: str = ""
    can_cancel: bool = False
    coverage: Literal["none", "partial", "full"] = "none"
    coverage_text: str = ""


class BuyerRequestDetailOut(BaseModel):
    request: BuyerRequestOut
    timeline: list[TimelineStep]


class BuyerRequirementOut(RequirementFields):
    delivery: DeliveryOut
    status_label: str = ""


class BuyerRequirementDetailOut(BaseModel):
    requirement: BuyerRequirementOut
    timeline: list[TimelineStep]


class MineOut(BaseModel):
    requests: list[BuyerRequestOut]
    requirements: list[BuyerRequirementOut]


class BuyerStockCard(PublicStockCard):
    distance_band: Optional[str] = None


class BuyerStockOut(BaseModel):
    verified: bool
    items: list[BuyerStockCard]


class LotStep(BaseModel):
    label: str
    at: datetime


class BuyerLotOut(PublicLotOut):
    status: str
    distance_band: Optional[str] = None
    indicative_price: Optional[PriceRange] = None
    price_on_request: bool = False
    source: str = ""
    history: list[LotStep] = []
    can_request: bool = False


class DeliveryIn(BaseModel):
    delivery_same_as_registered: bool = True
    delivery_address: str = ""
    delivery_city: str = ""
    delivery_state: str = ""
    delivery_pincode: str = ""
    timeline: str = ""
    needed_by: Optional[str] = None
    notes: str = ""


class RequestIn(DeliveryIn):
    lot_id: str = ""
    quantity_units: Optional[float] = None
    quantity_weight: Optional[float] = None
    weight_unit: Optional[str] = None


class RequirementIn(DeliveryIn):
    battery_type: str = ""
    quantity: Optional[float] = None
    unit: str = ""
    frequency: str = ""


# ---------- helpers ----------

async def buyer_ctx(user: CurrentUser = Depends(require_role("buyer"))) -> tuple[CurrentUser, Organisation]:
    org = Organisation.from_mongo(await db.organisations.find_one({"user_id": user.id, "kind": "buyer"}))
    if not org:
        raise HTTPException(status_code=403, detail="Please register your company first.")
    return user, org


async def verified_ctx(ctx=Depends(buyer_ctx)) -> tuple[CurrentUser, Organisation]:
    if ctx[1].status != "verified":
        raise HTTPException(status_code=403, detail="You can do this after the R9 team verifies your account.")
    return ctx


def _km(lat1, lng1, lat2, lng2) -> float:
    p1, p2 = math.radians(lat1), math.radians(lat2)
    a = math.sin((p2 - p1) / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(math.radians(lng2 - lng1) / 2) ** 2
    return 6371 * 2 * math.asin(math.sqrt(a))


def _band(org: Organisation, l: Listing, supplier: dict) -> str:
    """Band from the buyer's REGISTERED location only. The distance itself never leaves this function."""
    p = l.private.pickup
    lat, lng = (p.lat, p.lng) if p.lat is not None and p.lng is not None else (supplier["lat"], supplier["lng"])
    km = _km(org.lat, org.lng, lat, lng)
    return next(b[1] for b in BANDS if km <= b[0])


async def _live_lots() -> list[tuple[Listing, dict]]:
    docs = await db.listings.find({"status": "live", "deleted_at": None}).sort("updated_at", -1).limit(1000).to_list(1000)
    listings = [Listing.from_mongo(d) for d in docs]
    ids = list({ObjectId(l.org_id) for l in listings})
    suppliers = {str(o["_id"]): o async for o in db.organisations.find({"_id": {"$in": ids}, "status": "verified"}, {"lat": 1, "lng": 1})}
    return [(l, suppliers[l.org_id]) for l in listings if l.org_id in suppliers]


def _weight_kg(l: Listing) -> float:
    return (remaining(l)["remaining_weight"] or 0) * (1000 if l.weight_unit == "tons" else 1)


def _errors(errors: dict):
    if errors:
        raise HTTPException(status_code=422, detail={"message": "Please fix the highlighted fields.", "fields": errors})


def _delivery(body: DeliveryIn, org: Organisation, errors: dict) -> Optional[Delivery]:
    if body.delivery_same_as_registered:
        return Delivery(same_as_registered=True, address=org.address, city=org.city, state=org.state, pincode=org.pincode, lat=org.lat, lng=org.lng)
    address, city, pin = body.delivery_address.strip(), body.delivery_city.strip(), body.delivery_pincode.strip()
    if not 5 <= len(address) <= 300:
        errors["delivery_address"] = "Enter the full delivery address."
    if not 2 <= len(city) <= 60:
        errors["delivery_city"] = "City is required."
    if body.delivery_state not in STATES:
        errors["delivery_state"] = "Choose a state from the list."
    geo = lookup_pincode(pin)
    if not geo:
        errors["delivery_pincode"] = "We could not find this pincode in India. Please check it."
    if any(k.startswith("delivery_") for k in errors):
        return None
    return Delivery(same_as_registered=False, address=address, city=city, state=body.delivery_state, pincode=pin, lat=geo[0], lng=geo[1])


def _timeline(body: DeliveryIn, errors: dict) -> Optional[str]:
    if body.timeline not in _TIMELINE_IDS:
        errors["timeline"] = "Choose when you need it."
        return None
    if body.timeline != "by_date":
        return None
    try:
        needed = date.fromisoformat(body.needed_by or "")
    except ValueError:
        errors["needed_by"] = "Choose the date you need it by."
        return None
    if needed < utcnow().date():
        errors["needed_by"] = "The date cannot be in the past."
    return needed.isoformat()


async def _next_id(key: str, prefix: str) -> str:
    counter = await db.counters.find_one_and_update({"_id": key}, {"$inc": {"seq": 1}}, upsert=True, return_document=ReturnDocument.AFTER)
    return f"{prefix}-{counter['seq']:06d}"


async def _record(entity_type: str, entity_id: str, from_status, to_status: str, actor: CurrentUser, reason: Optional[str] = None) -> None:
    entry = StatusHistory(entity_type=entity_type, entity_id=entity_id, from_status=from_status, to_status=to_status, reason=reason,
                          actor_user_id=actor.id, actor_email=actor.email, actor_role=actor.role or "", at=utcnow())
    await db.status_history.insert_one(entry.to_mongo())


async def _history(entity_type: str, entity_id: str) -> list[StatusHistory]:
    docs = await db.status_history.find({"entity_type": entity_type, "entity_id": entity_id}).sort("at", 1).to_list(200)
    return [StatusHistory.from_mongo(d) for d in docs]


def _request_out(r: BuyerRequest, covered: float = 0) -> BuyerRequestOut:
    """Coverage is one total only: never which lots, how many lots or whose."""
    basis, want = alloc.basis_of(r), alloc.requested_quantity(r)
    state = "none" if covered <= 0 or r.status == "cancelled" else "full" if covered >= want - alloc.EPS else "partial"
    text = {"none": "", "full": "Your request is covered.",
            "partial": f"Partly covered: {alloc.quantity_label(covered, basis)} of {alloc.quantity_label(want, basis)}."}[state]
    return BuyerRequestOut.model_validate({**r.model_dump(), "status_label": _REQUEST_WORDS[r.status], "can_cancel": r.status == "new",
                                           "coverage": state, "coverage_text": text})


def _requirement_out(r: Requirement) -> BuyerRequirementOut:
    return BuyerRequirementOut.model_validate({**r.model_dump(), "status_label": _REQUIREMENT_WORDS[r.status]})


# ---------- stock ----------

@router.get("/stock", response_model=BuyerStockOut)
async def buyer_stock(
    category: Optional[str] = None, battery_type: Optional[str] = None, brand: Optional[str] = None, condition: Optional[str] = None,
    min_quantity: Optional[float] = Query(None, ge=0), quantity_unit: Literal["units", "kg", "tons"] = "units",
    band: Optional[str] = None, q: Optional[str] = None, ctx=Depends(buyer_ctx),
):
    """Live lots. Verified buyers get them nearest band first; the band always comes from the buyer's registered location."""
    _, org = ctx
    verified = org.status == "verified"
    if band and (not verified or band not in _BAND_RANK):
        raise HTTPException(status_code=403 if not verified else 422, detail="Distance filter is available after your account is verified." if not verified else "Unknown distance band.")
    brand_rx = re.compile(re.escape(brand.strip()), re.I) if brand and brand.strip() else None
    title_rx = re.compile(re.escape(q.strip()), re.I) if q and q.strip() else None
    items = []
    for l, supplier in await _live_lots():
        if category and l.category != category or battery_type and l.battery_type != battery_type or condition and l.condition != condition:
            continue
        if brand_rx and not brand_rx.search(l.brand) or title_rx and not title_rx.search(l.title):
            continue
        if min_quantity:
            have = (remaining(l)["remaining_units"] or 0) if quantity_unit == "units" else _weight_kg(l) / (1000 if quantity_unit == "tons" else 1)
            if have < min_quantity:
                continue
        lot_band = _band(org, l, supplier) if verified else None
        if band and (lot_band != band if band == "over_500" else _BAND_RANK[lot_band] > _BAND_RANK[band]):
            continue
        items.append(BuyerStockCard(**_card_fields(l), distance_band=lot_band))
    if verified:
        items.sort(key=lambda c: _BAND_RANK[c.distance_band])  # stable: newest first inside a band
    return BuyerStockOut(verified=verified, items=items)


def _lot_history(l: Listing, items: list[StatusHistory]) -> list[LotStep]:
    # Reserve and release steps are left out: they would show other buyers' activity.
    return [LotStep(label=_LOT_WORDS[h.to_status], at=h.at) for h in items
            if h.to_status in _LOT_WORDS and h.from_status != h.to_status and "reserved" not in (h.from_status, h.to_status)]


@router.get("/stock/{lot_id}", response_model=BuyerLotOut)
async def buyer_lot(lot_id: str, ctx=Depends(buyer_ctx)):
    _, org = ctx
    l = Listing.from_mongo(await db.listings.find_one({"lot_id": lot_id, "deleted_at": None}))
    supplier = l and await db.organisations.find_one({"_id": ObjectId(l.org_id)}, {"status": 1, "lat": 1, "lng": 1})
    if not l or not supplier:
        raise HTTPException(status_code=404, detail="This lot is not available.")
    live = l.status == "live" and supplier["status"] == "verified"
    # A lot that is no longer live stays readable only for a buyer who already asked for it.
    if not live and not (await db.requests.find_one({"buyer_org_id": org.id, "listing_id": l.id}, {"_id": 1})):
        raise HTTPException(status_code=404, detail="This lot is not available.")
    verified = org.status == "verified"
    return BuyerLotOut(
        **_card_fields(l), voltage=l.voltage, capacity=l.capacity, specifications=_public_specs(l), recoverable_materials=l.recoverable_materials,
        suitable_recycler=l.suitable_recycler, safety_notes=l.safety_notes, photo_ids=l.photo_ids, status=l.status,
        distance_band=_band(org, l, supplier) if verified else None,
        indicative_price=l.indicative_price if verified else None, price_on_request=verified and l.indicative_price is None,
        source="" if l.hide_source else _GENERIC_SOURCE.get(l.source_type, ""), history=_lot_history(l, await _history("listing", l.id)),
        can_request=verified and live)


# ---------- requests ----------

@router.post("/requests", response_model=BuyerRequestOut, status_code=201)
async def raise_request(body: RequestIn, ctx=Depends(verified_ctx)):
    user, org = ctx
    l = Listing.from_mongo(await db.listings.find_one({"lot_id": body.lot_id, "status": "live", "deleted_at": None}))
    if not l or not await db.organisations.find_one({"_id": ObjectId(l.org_id), "status": "verified"}, {"_id": 1}):
        raise HTTPException(status_code=404, detail="This lot is not available any more.")
    errors: dict[str, str] = {}
    units, weight = body.quantity_units, body.quantity_weight
    if not units and not weight:
        errors["quantity"] = "Enter how much you need, in units or in weight."
    if units is not None and not 0 < units <= 100_000_000:
        errors["quantity_units"] = "Enter a number above 0."
    if weight is not None and not 0 < weight <= 100_000_000:
        errors["quantity_weight"] = "Enter a number above 0."
    if weight and body.weight_unit not in ("kg", "tons"):
        errors["weight_unit"] = "Choose kg or tons."
    delivery = _delivery(body, org, errors)
    needed_by = _timeline(body, errors)
    _errors(errors)
    now = utcnow()
    r = BuyerRequest(
        request_id=await _next_id("request_id", "R9-REQ"), lot_id=l.lot_id, lot_title=l.title, battery_type=l.battery_type,
        quantity_units=units or None, quantity_weight=weight or None, weight_unit=body.weight_unit if weight else None,
        timeline=body.timeline, needed_by=needed_by, notes=body.notes.strip()[:2000], status="new", created_at=now, updated_at=now,
        buyer_org_id=org.id, buyer_user_id=user.id, listing_id=l.id, delivery=delivery)
    res = await db.requests.insert_one(r.to_mongo())
    r.id = str(res.inserted_id)
    await _record("request", r.id, None, "new", user)
    return _request_out(r)


@router.get("/requests", response_model=MineOut)
async def my_requests(ctx=Depends(buyer_ctx)):
    _, org = ctx
    mine = {"buyer_org_id": org.id}
    reqs = await db.requests.find(mine).sort("created_at", -1).to_list(500)
    needs = await db.requirements.find(mine).sort("created_at", -1).to_list(500)
    got = await alloc.covered([str(d["_id"]) for d in reqs])
    return MineOut(requests=[_request_out(BuyerRequest.from_mongo(d), got.get(str(d["_id"]), 0)) for d in reqs],
                   requirements=[_requirement_out(Requirement.from_mongo(d)) for d in needs])


async def _own_request(request_id: str, org: Organisation) -> BuyerRequest:
    r = BuyerRequest.from_mongo(await db.requests.find_one({"_id": _oid(request_id), "buyer_org_id": org.id}))
    if not r:
        raise HTTPException(status_code=404, detail="Request not found.")
    return r


async def _request_detail(r: BuyerRequest) -> BuyerRequestDetailOut:
    steps = []
    for h in await _history("request", r.id):
        status = "cancelled" if h.reason == "cancelled_by_buyer" else h.to_status
        if h.from_status != h.to_status:
            steps.append(TimelineStep(status=status, label="Cancelled by you" if h.reason == "cancelled_by_buyer" else _REQUEST_WORDS[status], at=h.at))
    return BuyerRequestDetailOut(request=_request_out(r, (await alloc.covered([r.id])).get(r.id, 0)), timeline=steps)


@router.get("/requests/{request_id}", response_model=BuyerRequestDetailOut)
async def get_request(request_id: str, ctx=Depends(buyer_ctx)):
    return await _request_detail(await _own_request(request_id, ctx[1]))


@router.post("/requests/{request_id}/cancel", response_model=BuyerRequestDetailOut)
async def cancel_request(request_id: str, ctx=Depends(buyer_ctx)):
    user, org = ctx
    r = await _own_request(request_id, org)
    done = await db.requests.update_one({"_id": ObjectId(r.id), "status": "new"},
                                        {"$set": {"status": "cancelled", "closed_reason": "cancelled_by_buyer", "updated_at": utcnow()}})
    if not done.modified_count:
        if r.status == "cancelled":
            raise HTTPException(status_code=409, detail="This request is already cancelled.")
        if r.status == "closed":
            raise HTTPException(status_code=409, detail="This request is already closed.")
        raise HTTPException(status_code=409, detail="R9 is already working on this request. Please contact R9 to change or cancel it.")
    await alloc.release_request(r.id, user, "cancelled by buyer")
    await _record("request", r.id, "new", "cancelled", user, "cancelled_by_buyer")
    return await _request_detail(await _own_request(request_id, org))


# ---------- requirements ----------

@router.post("/requirements", response_model=BuyerRequirementOut, status_code=201)
async def post_requirement(body: RequirementIn, ctx=Depends(verified_ctx)):
    user, org = ctx
    errors: dict[str, str] = {}
    if body.battery_type not in _BATTERY_IDS:
        errors["battery_type"] = "Choose the battery type."
    if body.quantity is None or not 0 < body.quantity <= 100_000_000:
        errors["quantity"] = "Enter the quantity as a number above 0."
    if body.unit not in {u["id"] for u in REQUIREMENT_UNITS}:
        errors["unit"] = "Choose tons, kg or units."
    if body.frequency not in {f["id"] for f in FREQUENCIES}:
        errors["frequency"] = "Choose one time or every month."
    delivery = _delivery(body, org, errors)
    needed_by = _timeline(body, errors)
    _errors(errors)
    now = utcnow()
    r = Requirement(
        requirement_id=await _next_id("requirement_id", "R9-NEED"), battery_type=body.battery_type, quantity=body.quantity, unit=body.unit,
        frequency=body.frequency, timeline=body.timeline, needed_by=needed_by, notes=body.notes.strip()[:2000], status="open",
        created_at=now, updated_at=now, buyer_org_id=org.id, buyer_user_id=user.id, delivery=delivery)
    res = await db.requirements.insert_one(r.to_mongo())
    r.id = str(res.inserted_id)
    await _record("requirement", r.id, None, "open", user)
    return _requirement_out(r)


async def _own_requirement(requirement_id: str, org: Organisation) -> Requirement:
    r = Requirement.from_mongo(await db.requirements.find_one({"_id": _oid(requirement_id), "buyer_org_id": org.id}))
    if not r:
        raise HTTPException(status_code=404, detail="Requirement not found.")
    return r


async def _requirement_detail(r: Requirement) -> BuyerRequirementDetailOut:
    return BuyerRequirementDetailOut(requirement=_requirement_out(r),
                                     timeline=[TimelineStep(status=h.to_status, label=_REQUIREMENT_WORDS[h.to_status], at=h.at) for h in await _history("requirement", r.id)])


@router.get("/requirements/{requirement_id}", response_model=BuyerRequirementDetailOut)
async def get_requirement(requirement_id: str, ctx=Depends(buyer_ctx)):
    return await _requirement_detail(await _own_requirement(requirement_id, ctx[1]))


@router.post("/requirements/{requirement_id}/close", response_model=BuyerRequirementDetailOut)
async def close_requirement(requirement_id: str, ctx=Depends(buyer_ctx)):
    user, org = ctx
    r = await _own_requirement(requirement_id, org)
    done = await db.requirements.update_one({"_id": ObjectId(r.id), "status": {"$in": ["open", "sourcing"]}}, {"$set": {"status": "closed", "updated_at": utcnow()}})
    if not done.modified_count:
        raise HTTPException(status_code=409, detail="This requirement is already closed." if r.status == "closed" else "This requirement is already fulfilled.")
    await _record("requirement", r.id, r.status, "closed", user, "closed_by_buyer")
    return await _requirement_detail(await _own_requirement(requirement_id, org))
