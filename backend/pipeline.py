"""Admin: requests pipeline, matching, requirements board, internal notes, record activity, sample requests."""
import re
from datetime import timedelta
from typing import Literal, Optional

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

import alloc
from alloc import Allocation
from auth import CurrentUser, require_role
from buyer import BuyerRequest, Delivery, Requirement, _km, _next_id
from core import AdminOrgOut, Checks, InternalNote, Organisation, StatusHistory, db, utcnow
from listings import AdminListingOut, Listing, _oid, admin_out, save_listing
from orgs import lookup_pincode

router = APIRouter(prefix="/admin", tags=["admin pipeline"], dependencies=[Depends(require_role("admin"))])
admin_user = require_role("admin")

STAGES = ["new", "matching", "offer_sent", "confirmed", "closed", "cancelled"]
OPEN_STAGES = ["new", "matching", "offer_sent", "confirmed"]
REQUIREMENT_STAGES = ["open", "sourcing", "fulfilled", "closed"]
NOTE_ENTITIES = {"request": "requests", "requirement": "requirements", "listing": "listings", "organisation": "organisations"}


class BuyerSummary(BaseModel):
    id: str
    name: str
    city: str
    status: str


class AdminRequestOut(BuyerRequest):
    buyer: Optional[BuyerSummary] = None
    basis: str = "units"
    requested: float = 0
    covered: float = 0
    requested_label: str = ""
    covered_label: str = ""


class AdminRequirementOut(Requirement):
    buyer: Optional[BuyerSummary] = None


class AllocationOut(Allocation):
    quantity_label: str = ""
    lot_title: str = ""
    lot_status: str = ""
    supplier_name: str = ""
    supplier_city: str = ""
    buyer_name: str = ""
    km: Optional[int] = None


class RequestsOut(BaseModel):
    requests: list[AdminRequestOut]
    counts: dict[str, int]


class RequestDetailOut(BaseModel):
    request: AdminRequestOut
    buyer: Optional[AdminOrgOut] = None
    listing: Optional[AdminListingOut] = None
    allocations: list[AllocationOut]
    notes: list[InternalNote]
    history: list[StatusHistory]


class Candidate(BaseModel):
    listing_id: str
    lot_id: str
    title: str
    battery_type: Optional[str] = None
    status: str = "live"
    supplier_name: str
    supplier_city: str
    pickup_pincode: str
    km: int
    is_requested_lot: bool = False
    is_sample: bool = False
    available: Optional[float] = None
    available_label: str = ""
    suggested: float = 0


class SuggestOut(BaseModel):
    basis: str
    requested: float
    already_covered: float
    to_cover: float
    suggested_total: float
    shortfall: float
    requested_label: str
    shortfall_label: str
    candidates: list[Candidate]
    manual_check: list[Candidate]


class RequirementDetailOut(BaseModel):
    requirement: AdminRequirementOut
    buyer: Optional[AdminOrgOut] = None
    candidates: list[Candidate]
    notes: list[InternalNote]
    history: list[StatusHistory]


class RequirementsOut(BaseModel):
    requirements: list[AdminRequirementOut]
    counts: dict[str, int]


class StatusIn(BaseModel):
    status: str
    internal_note: str = ""


class MessageIn(BaseModel):
    buyer_message: str = ""


class AllocItem(BaseModel):
    listing_id: str
    quantity: float


class AllocIn(BaseModel):
    items: list[AllocItem]
    move_to: Optional[Literal["matching", "offer_sent"]] = None


class NoteIn(BaseModel):
    entity_type: str
    entity_id: str
    text: str


class SourceIn(BaseModel):
    hidden: bool


class ActivityOut(BaseModel):
    requests: list[AdminRequestOut] = []
    requirements: list[AdminRequirementOut] = []
    allocations: list[AllocationOut] = []


# ---------- helpers ----------

async def _buyers(org_ids: set[str]) -> dict[str, BuyerSummary]:
    cursor = db.organisations.find({"_id": {"$in": [ObjectId(i) for i in org_ids]}}, {"name": 1, "city": 1, "status": 1})
    return {str(o["_id"]): BuyerSummary(id=str(o["_id"]), name=o["name"], city=o["city"], status=o["status"]) async for o in cursor}


async def _requests_out(reqs: list[BuyerRequest]) -> list[AdminRequestOut]:
    buyers = await _buyers({r.buyer_org_id for r in reqs})
    got = await alloc.covered([r.id for r in reqs])
    out = []
    for r in reqs:
        basis, want, have = alloc.basis_of(r), alloc.requested_quantity(r), got.get(r.id, 0)
        out.append(AdminRequestOut.model_validate({
            **r.model_dump(), "buyer": buyers.get(r.buyer_org_id), "basis": basis, "requested": want, "covered": have,
            "requested_label": alloc.quantity_label(want, basis), "covered_label": alloc.quantity_label(have, basis)}))
    return out


async def _requirements_out(needs: list[Requirement]) -> list[AdminRequirementOut]:
    buyers = await _buyers({r.buyer_org_id for r in needs})
    return [AdminRequirementOut.model_validate({**r.model_dump(), "buyer": buyers.get(r.buyer_org_id)}) for r in needs]


async def _allocations_out(query: dict, delivery: Optional[Delivery] = None) -> list[AllocationOut]:
    rows = [Allocation.from_mongo(d) for d in await db.allocations.find(query).sort("created_at", -1).to_list(500)]
    lots = {str(d["_id"]): Listing.from_mongo(d) async for d in db.listings.find({"_id": {"$in": [ObjectId(a.listing_id) for a in rows]}})}
    org_ids = {a.supplier_org_id for a in rows} | {a.buyer_org_id for a in rows}
    orgs = {str(o["_id"]): o async for o in db.organisations.find({"_id": {"$in": [ObjectId(i) for i in org_ids]}}, {"name": 1, "city": 1, "lat": 1, "lng": 1})}
    out = []
    for a in rows:
        l, supplier = lots.get(a.listing_id), orgs.get(a.supplier_org_id, {})
        out.append(AllocationOut.model_validate({
            **a.model_dump(), "quantity_label": alloc.quantity_label(a.quantity, a.basis), "lot_title": l.title if l else "", "lot_status": l.status if l else "",
            "supplier_name": supplier.get("name", ""), "supplier_city": supplier.get("city", ""), "buyer_name": orgs.get(a.buyer_org_id, {}).get("name", ""),
            "km": round(_km(delivery.lat, delivery.lng, *_spot(l, supplier))) if delivery and l and supplier else None}))
    return out


def _spot(l: Listing, supplier: dict) -> tuple[float, float]:
    p = l.private.pickup
    return (p.lat, p.lng) if p.lat is not None and p.lng is not None else (supplier["lat"], supplier["lng"])


async def _history(entity_type: str, entity_id: str) -> list[StatusHistory]:
    docs = await db.status_history.find({"entity_type": entity_type, "entity_id": entity_id}).sort("at", -1).to_list(300)
    return [StatusHistory.from_mongo(d) for d in docs]


async def _notes(entity_type: str, entity_id: str) -> list[InternalNote]:
    docs = await db.internal_notes.find({"entity_type": entity_type, "entity_id": entity_id}).sort("created_at", -1).to_list(300)
    return [InternalNote.from_mongo(d) for d in docs]


async def _log(entity_type: str, entity_id: str, old: str, new: str, user: CurrentUser, reason: Optional[str] = None, note: str = "") -> None:
    entry = StatusHistory(entity_type=entity_type, entity_id=entity_id, from_status=old, to_status=new, reason=reason,
                          internal_note=note.strip()[:1000] or None, actor_user_id=user.id, actor_email=user.email, actor_role="admin", at=utcnow())
    await db.status_history.insert_one(entry.to_mongo())


async def _request(request_id: str) -> BuyerRequest:
    r = BuyerRequest.from_mongo(await db.requests.find_one({"_id": _oid(request_id)}))
    if not r:
        raise HTTPException(status_code=404, detail="Request not found.")
    return r


async def _requirement(requirement_id: str) -> Requirement:
    r = Requirement.from_mongo(await db.requirements.find_one({"_id": _oid(requirement_id)}))
    if not r:
        raise HTTPException(status_code=404, detail="Requirement not found.")
    return r


async def _candidates(battery_type: Optional[str], delivery: Delivery, basis: str, first_listing_id: Optional[str] = None) -> list[Candidate]:
    """Live lots of verified suppliers, requested lot first, then nearest to the delivery location."""
    query: dict = {"status": "live", "deleted_at": None}
    if battery_type:
        query["battery_type"] = battery_type
    lots = [Listing.from_mongo(d) for d in await db.listings.find(query).limit(1000).to_list(1000)]
    suppliers = {str(o["_id"]): o async for o in db.organisations.find(
        {"_id": {"$in": [ObjectId(l.org_id) for l in lots]}, "status": "verified"}, {"name": 1, "city": 1, "lat": 1, "lng": 1})}
    out = []
    for l in lots:
        s = suppliers.get(l.org_id)
        if not s:
            continue
        free = alloc.available(l, basis)
        out.append(Candidate(
            listing_id=l.id, lot_id=l.lot_id, title=l.title, battery_type=l.battery_type, supplier_name=s["name"], supplier_city=l.private.pickup.city or s["city"],
            pickup_pincode=l.private.pickup.pincode or "", km=round(_km(delivery.lat, delivery.lng, *_spot(l, s))), is_requested_lot=l.id == first_listing_id,
            is_sample=l.is_sample, available=free, available_label=alloc.quantity_label(free, basis) if free is not None else ""))
    return sorted(out, key=lambda c: (not c.is_requested_lot, c.km))


# ---------- requests pipeline ----------

@router.get("/requests", response_model=RequestsOut)
async def list_requests(q: Optional[str] = None):
    query: dict = {}
    if q and q.strip():
        rx = {"$regex": re.escape(q.strip()), "$options": "i"}
        query["$or"] = [{"request_id": rx}, {"lot_id": rx}, {"lot_title": rx}]
    reqs = [BuyerRequest.from_mongo(d) for d in await db.requests.find(query).sort("created_at", -1).to_list(1000)]
    counts = {s: 0 for s in STAGES}
    for r in reqs:
        counts[r.status] += 1
    return RequestsOut(requests=await _requests_out(reqs), counts=counts)


async def _detail(r: BuyerRequest) -> RequestDetailOut:
    buyer = AdminOrgOut.from_mongo(await db.organisations.find_one({"_id": ObjectId(r.buyer_org_id)}))
    l = Listing.from_mongo(await db.listings.find_one({"_id": ObjectId(r.listing_id)}))
    return RequestDetailOut(
        request=(await _requests_out([r]))[0], buyer=buyer, listing=(await admin_out([l]))[0] if l else None,
        allocations=await _allocations_out({"request_id": r.id}, r.delivery), notes=await _notes("request", r.id), history=await _history("request", r.id))


@router.get("/requests/{request_id}", response_model=RequestDetailOut)
async def get_request(request_id: str):
    return await _detail(await _request(request_id))


@router.post("/requests/{request_id}/status", response_model=RequestDetailOut)
async def move_request(request_id: str, body: StatusIn, user: CurrentUser = Depends(admin_user)):
    r = await _request(request_id)
    if body.status not in STAGES:
        raise HTTPException(status_code=422, detail="Unknown status.")
    if r.status in ("closed", "cancelled"):
        raise HTTPException(status_code=409, detail="This request is finished and cannot be moved.")
    if body.status == r.status:
        raise HTTPException(status_code=409, detail="The request is already at this stage.")
    if body.status == "closed" and r.status != "confirmed":
        raise HTTPException(status_code=409, detail="Only a Confirmed request can be closed as done. Use Cancel to stop a request that is not confirmed.")
    if body.status == "confirmed" and not await alloc.active_for(r.id):
        raise HTTPException(status_code=409, detail="Allocate lots to this request before confirming it.")
    done = await db.requests.update_one({"_id": ObjectId(r.id), "status": r.status}, {"$set": {
        "status": body.status, "updated_at": utcnow(), "closed_reason": "cancelled_by_r9" if body.status == "cancelled" else None}})
    if not done.modified_count:
        raise HTTPException(status_code=409, detail="This request was just changed by someone else. Please reload.")
    if body.status == "closed":
        await alloc.sell_request(r.id, user)
    elif body.status == "cancelled":
        await alloc.release_request(r.id, user, "request cancelled")
    await _log("request", r.id, r.status, body.status, user, note=body.internal_note)
    return await _detail(await _request(request_id))


@router.put("/requests/{request_id}/message", response_model=RequestDetailOut)
async def set_buyer_message(request_id: str, body: MessageIn, user: CurrentUser = Depends(admin_user)):
    r = await _request(request_id)
    await db.requests.update_one({"_id": ObjectId(r.id)}, {"$set": {"buyer_message": body.buyer_message.strip()[:1000], "updated_at": utcnow()}})
    await _log("request", r.id, r.status, r.status, user, "Message to buyer updated")
    return await _detail(await _request(request_id))


@router.get("/requests/{request_id}/suggest", response_model=SuggestOut)
async def suggest_lots(request_id: str, widen: bool = False):
    r = await _request(request_id)
    basis, want = alloc.basis_of(r), alloc.requested_quantity(r)
    have = (await alloc.covered([r.id])).get(r.id, 0)
    need = left = max(0.0, round(want - have, 3))
    usable, manual = [], []
    for c in await _candidates(None if widen else r.battery_type, r.delivery, basis, r.listing_id):
        if c.available is None:
            manual.append(c)
            continue
        if c.available <= 0:
            continue
        c.suggested = round(min(c.available, left), 3)
        left = round(left - c.suggested, 3)
        usable.append(c)
    return SuggestOut(basis=basis, requested=want, already_covered=have, to_cover=need, suggested_total=round(need - left, 3), shortfall=left,
                      requested_label=alloc.quantity_label(want, basis), shortfall_label=alloc.quantity_label(left, basis) if left > 0 else "",
                      candidates=usable, manual_check=manual)


@router.post("/requests/{request_id}/allocations", response_model=RequestDetailOut)
async def confirm_allocation(request_id: str, body: AllocIn, user: CurrentUser = Depends(admin_user)):
    r = await _request(request_id)
    if r.status not in OPEN_STAGES:
        raise HTTPException(status_code=409, detail="This request is finished. Lots cannot be allocated to it.")
    items = [i for i in body.items if i.quantity > 0]
    if not items:
        raise HTTPException(status_code=422, detail="Choose at least one lot and a quantity above 0.")
    if len({i.listing_id for i in items}) != len(items):
        raise HTTPException(status_code=422, detail="Each lot can be listed only once.")
    still = alloc.requested_quantity(r) - (await alloc.covered([r.id])).get(r.id, 0)
    if sum(i.quantity for i in items) > still + alloc.EPS:
        basis = alloc.basis_of(r)
        raise HTTPException(status_code=409, detail=f"This is more than the request still needs ({alloc.quantity_label(max(0.0, round(still, 3)), basis)}). Reduce the quantities.")
    made: list[Allocation] = []
    try:
        for i in items:
            made.append(await alloc.take(i.listing_id, r, i.quantity, user))
    except HTTPException:
        for a in made:  # all or nothing
            await alloc.give_back(a, user, "allocation not completed")
        raise
    if (await _request(request_id)).status not in OPEN_STAGES:  # cancelled or closed while we were allocating
        for a in made:
            await alloc.give_back(a, user, "request was finished")
        raise HTTPException(status_code=409, detail="This request was just finished by someone else. Nothing was allocated.")
    total = alloc.quantity_label(sum(a.quantity for a in made), alloc.basis_of(r))
    target = body.move_to if body.move_to and r.status in ("new", "matching") and body.move_to != r.status else r.status
    if target != r.status:
        await db.requests.update_one({"_id": ObjectId(r.id)}, {"$set": {"status": target, "updated_at": utcnow()}})
    await _log("request", r.id, r.status, target, user, f"Allocated {total} from {len(made)} {'lot' if len(made) == 1 else 'lots'}: {', '.join(a.lot_id for a in made)}")
    return await _detail(await _request(request_id))


@router.delete("/requests/{request_id}/allocations/{allocation_id}", response_model=RequestDetailOut)
async def remove_allocation(request_id: str, allocation_id: str, user: CurrentUser = Depends(admin_user)):
    r = await _request(request_id)
    a = Allocation.from_mongo(await db.allocations.find_one({"_id": _oid(allocation_id), "request_id": r.id}))
    if not a or a.status != "active":
        raise HTTPException(status_code=409, detail="This allocation is not active any more.")
    await alloc.give_back(a, user, "allocation removed")
    await _log("request", r.id, r.status, r.status, user, f"Released {alloc.quantity_label(a.quantity, a.basis)} from {a.lot_id}")
    return await _detail(r)


# ---------- requirements board ----------

@router.get("/requirements", response_model=RequirementsOut)
async def list_requirements(status: Optional[str] = None, battery_type: Optional[str] = None, q: Optional[str] = None):
    query: dict = {}
    if status:
        query["status"] = status
    if battery_type:
        query["battery_type"] = battery_type
    needs = await _requirements_out([Requirement.from_mongo(d) for d in await db.requirements.find(query).sort("created_at", -1).to_list(1000)])
    if q and q.strip():
        rx = re.compile(re.escape(q.strip()), re.I)
        needs = [n for n in needs if rx.search(" ".join([n.requirement_id, n.notes, n.delivery.city, n.delivery.pincode, n.buyer.name if n.buyer else ""]))]
    counts = {s: await db.requirements.count_documents({"status": s}) for s in REQUIREMENT_STAGES}
    return RequirementsOut(requirements=needs, counts=counts)


async def _requirement_detail(r: Requirement) -> RequirementDetailOut:
    basis = "units" if r.unit == "units" else "kg"
    cands = await _candidates(r.battery_type, r.delivery, basis)
    return RequirementDetailOut(
        requirement=(await _requirements_out([r]))[0], buyer=AdminOrgOut.from_mongo(await db.organisations.find_one({"_id": ObjectId(r.buyer_org_id)})),
        candidates=cands[:50], notes=await _notes("requirement", r.id), history=await _history("requirement", r.id))


@router.get("/requirements/{requirement_id}", response_model=RequirementDetailOut)
async def get_requirement(requirement_id: str):
    return await _requirement_detail(await _requirement(requirement_id))


@router.post("/requirements/{requirement_id}/status", response_model=RequirementDetailOut)
async def move_requirement(requirement_id: str, body: StatusIn, user: CurrentUser = Depends(admin_user)):
    r = await _requirement(requirement_id)
    if body.status not in REQUIREMENT_STAGES:
        raise HTTPException(status_code=422, detail="Unknown status.")
    if body.status == r.status:
        raise HTTPException(status_code=409, detail="The requirement already has this status.")
    await db.requirements.update_one({"_id": ObjectId(r.id)}, {"$set": {"status": body.status, "updated_at": utcnow()}})
    await _log("requirement", r.id, r.status, body.status, user, note=body.internal_note)
    return await _requirement_detail(await _requirement(requirement_id))


# ---------- notes, source label, record activity ----------

@router.get("/notes", response_model=list[InternalNote])
async def list_notes(entity_type: str, entity_id: str):
    if entity_type not in NOTE_ENTITIES:
        raise HTTPException(status_code=422, detail="Unknown record type.")
    return await _notes(entity_type, entity_id)


@router.post("/notes", response_model=InternalNote, status_code=201)
async def add_note(body: NoteIn, user: CurrentUser = Depends(admin_user)):
    text = body.text.strip()
    if body.entity_type not in NOTE_ENTITIES:
        raise HTTPException(status_code=422, detail="Unknown record type.")
    if not 1 <= len(text) <= 2000:
        raise HTTPException(status_code=422, detail="Write a note of up to 2000 characters.")
    if not await db[NOTE_ENTITIES[body.entity_type]].find_one({"_id": _oid(body.entity_id)}, {"_id": 1}):
        raise HTTPException(status_code=404, detail="Record not found.")
    note = InternalNote(entity_type=body.entity_type, entity_id=body.entity_id, text=text, author_user_id=user.id, author_email=user.email, created_at=utcnow())
    note.id = str((await db.internal_notes.insert_one(note.to_mongo())).inserted_id)
    return note


@router.post("/listings/{listing_id}/source", response_model=AdminListingOut)
async def set_source_hidden(listing_id: str, body: SourceIn):
    l = Listing.from_mongo(await db.listings.find_one({"_id": _oid(listing_id), "deleted_at": None}))
    if not l:
        raise HTTPException(status_code=404, detail="Listing not found.")
    l.hide_source = body.hidden
    await save_listing(l)
    return (await admin_out([l]))[0]


@router.get("/listings/{listing_id}/allocations", response_model=list[AllocationOut])
async def listing_allocations(listing_id: str):
    return await _allocations_out({"listing_id": listing_id})


@router.get("/organisations/{org_id}/activity", response_model=ActivityOut)
async def organisation_activity(org_id: str):
    org = await db.organisations.find_one({"_id": _oid(org_id)}, {"kind": 1})
    if not org:
        raise HTTPException(status_code=404, detail="Record not found.")
    if org["kind"] == "supplier":
        return ActivityOut(allocations=await _allocations_out({"supplier_org_id": org_id}))
    mine = {"buyer_org_id": org_id}
    return ActivityOut(
        requests=await _requests_out([BuyerRequest.from_mongo(d) for d in await db.requests.find(mine).sort("created_at", -1).to_list(500)]),
        requirements=await _requirements_out([Requirement.from_mongo(d) for d in await db.requirements.find(mine).sort("created_at", -1).to_list(500)]))


# ---------- sample requests (is_sample only) ----------

SAMPLE_BUYER = ("buyer-ncr", "R9 Sample Buyer (internal)", "Faridabad", "Haryana", "121003")
SAMPLE_REQUESTS = [  # key, battery type of the sample lot to ask for, units, weight, weight unit, timeline, status, notes
    ("req-1", "lead_acid_inverter", None, 5, "tons", "within_2_weeks", "new", "Sample request. Shows how a buyer request looks."),
    ("req-2", "lead_acid_automotive", None, 12, "tons", "within_1_month", "matching", "Sample request. Larger than one lot, to be covered from several lots."),
    ("req-3", "li_ion_laptop", 300, None, None, "flexible", "new", "Sample request."),
]
SAMPLE_REQUIREMENTS = [  # key, battery type, quantity, unit, frequency, timeline, status, notes
    ("need-1", "lead_acid_inverter", 1000, "tons", "per_month", "flexible", "open", "Sample requirement. Lead-acid inverter batteries every month."),
    ("need-2", "li_ion_ev", 20, "tons", "one_time", "within_1_month", "sourcing", "Sample requirement. Lithium-ion EV packs."),
]


async def seed_sample_requests() -> dict:
    """Idempotent. Creates only is_sample records owned by an internal sample buyer. Skipped once sample data was removed."""
    flag = await db.settings.find_one({"_id": "sample_data"})
    if not flag or flag.get("state") != "seeded":
        return {"state": "skipped"}
    now = utcnow()
    key, name, city, state, pincode = SAMPLE_BUYER
    match = {"sample_key": key, "is_sample": True}
    if not await db.organisations.find_one(match, {"_id": 1}):
        lat, lng, precision = lookup_pincode(pincode)
        org = Organisation(
            kind="buyer", user_id=f"sample:{key}", email=f"sample-{key}@r9.internal", contact_person="R9 team", mobile="0000000000", name=name,
            org_type="recycling_factory", address="Sample address (internal)", city=city, state=state, pincode=pincode, lat=lat, lng=lng, geo_precision=precision,
            gstin="SAMPLE", pan="SAMPLE", checks=Checks(gstin_format_ok=False, pan_format_ok=False, pan_matches_gstin=False, checked_at=now),
            materials=[], status="verified", created_at=now, updated_at=now, is_sample=True)
        await db.organisations.insert_one({**org.to_mongo(), "sample_key": key})
    org = Organisation.from_mongo(await db.organisations.find_one(match))
    place = Delivery(same_as_registered=True, address=org.address, city=org.city, state=org.state, pincode=org.pincode, lat=org.lat, lng=org.lng)
    made = 0

    async def history(entity_type: str, entity_id: str, statuses: list[str], at) -> None:
        for i, s in enumerate(statuses):
            await db.status_history.insert_one({
                "entity_type": entity_type, "entity_id": entity_id, "from_status": statuses[i - 1] if i else None, "to_status": s, "reason": None, "internal_note": None,
                "actor_user_id": "system", "actor_email": "R9 sample data", "actor_role": "system", "at": at + timedelta(minutes=i), "is_sample": True})

    for i, (rkey, btype, units, weight, wunit, timeline, status, notes) in enumerate(SAMPLE_REQUESTS):
        if await db.requests.find_one({"sample_key": rkey, "is_sample": True}, {"_id": 1}):
            continue
        l = Listing.from_mongo(await db.listings.find_one({"is_sample": True, "battery_type": btype, "status": "live", "deleted_at": None}))
        if not l:
            continue
        at = now - timedelta(hours=5 * (i + 1))
        r = BuyerRequest(request_id=await _next_id("request_id", "R9-REQ"), lot_id=l.lot_id, lot_title=l.title, battery_type=l.battery_type, quantity_units=units,
                         quantity_weight=weight, weight_unit=wunit, timeline=timeline, notes=notes, status=status, created_at=at, updated_at=at,
                         buyer_org_id=org.id, buyer_user_id=org.user_id, listing_id=l.id, delivery=place, is_sample=True)
        res = await db.requests.insert_one({**r.to_mongo(), "sample_key": rkey})
        await history("request", str(res.inserted_id), ["new"] if status == "new" else ["new", status], at)
        made += 1
    for i, (rkey, btype, quantity, unit, frequency, timeline, status, notes) in enumerate(SAMPLE_REQUIREMENTS):
        if await db.requirements.find_one({"sample_key": rkey, "is_sample": True}, {"_id": 1}):
            continue
        at = now - timedelta(hours=7 * (i + 1))
        r = Requirement(requirement_id=await _next_id("requirement_id", "R9-NEED"), battery_type=btype, quantity=quantity, unit=unit, frequency=frequency,
                        timeline=timeline, notes=notes, status=status, created_at=at, updated_at=at, buyer_org_id=org.id, buyer_user_id=org.user_id,
                        delivery=place, is_sample=True)
        res = await db.requirements.insert_one({**r.to_mongo(), "sample_key": rkey})
        await history("requirement", str(res.inserted_id), ["open"] if status == "open" else ["open", status], at)
        made += 1
    return {"state": "seeded", "created": made}


async def release_sample_allocations(user: CurrentUser) -> None:
    """Before sample records are removed: give back sample-request quantity held on real lots, by exact allocation."""
    for d in await db.allocations.find({"is_sample": True, "status": "active"}).to_list(1000):
        if await db.listings.find_one({"_id": ObjectId(d["listing_id"]), "is_sample": {"$ne": True}}, {"_id": 1}):
            await alloc.give_back(Allocation.from_mongo(d), user, "sample data removed")
