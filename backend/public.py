"""Public (signed-out) stock preview, and internal sample stock."""
import asyncio
import io
import logging
import secrets
import uuid
from collections import OrderedDict
from datetime import timedelta
from pathlib import Path
from typing import Optional

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, Query, Response
from PIL import Image
from pydantic import BaseModel

import storage
from auth import require_role
from core import Checks, Organisation, db, utcnow
from listings import remaining as _remaining
from listings import (_BATTERY, _CONDITION, Listing, ListingPrivate, Pickup, PriceRange, Recoverable, SpecRow, _process_image, _reserved_label,
                      category_of, fill_card_defaults, next_lot_id, pickup_from_org, quantity_text)
from orgs import lookup_pincode
from reference import REFERENCE

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/public", tags=["public"])
admin_router = APIRouter(prefix="/admin/sample-data", tags=["admin sample data"], dependencies=[Depends(require_role("admin"))])


class PublicStockCard(BaseModel):
    """Everything a signed-out visitor may see in the stock list. No supplier, location or price fields."""
    lot_id: str
    title: str
    battery_type: Optional[str] = None
    brand: str = ""
    quantity_units: Optional[float] = None
    quantity_weight: Optional[float] = None
    weight_unit: Optional[str] = None
    condition: Optional[str] = None
    photo_id: Optional[str] = None
    is_sample: bool = False


class PublicLotOut(PublicStockCard):
    voltage: str = ""
    capacity: str = ""
    specifications: list[SpecRow] = []
    recoverable_materials: list[Recoverable] = []
    suitable_recycler: str = ""
    safety_notes: list[str] = []
    photo_ids: list[str] = []


class PublicStockOut(BaseModel):
    items: list[PublicStockCard]


def _card_fields(l: Listing) -> dict:
    left = _remaining(l)  # buyers and the public see only what is still free
    return dict(lot_id=l.lot_id, title=l.title, battery_type=l.battery_type, brand=l.brand, quantity_units=left["remaining_units"],
                quantity_weight=left["remaining_weight"], weight_unit=l.weight_unit, condition=l.condition,
                photo_id=l.photo_ids[0] if l.photo_ids else None, is_sample=l.is_sample)


def _public_specs(l: Listing) -> list[SpecRow]:
    rows = [("Battery type", _BATTERY.get(l.battery_type, "")), ("Brand / OEM", l.brand), ("Quantity", quantity_text(l.model_copy(update={"quantity_units": _remaining(l)["remaining_units"], "quantity_weight": _remaining(l)["remaining_weight"]}))),
            ("Voltage", l.voltage), ("Capacity", l.capacity), ("Condition", _CONDITION.get(l.condition, ""))]
    # Safety net: the assistant sometimes adds its own "Source" / collection rows; these are not buyer-safe.
    extra = [r for r in l.extra_specifications if not _reserved_label(r.label)]
    return [SpecRow(label=k, value=v) for k, v in rows if v] + extra


async def _supplier_verified(org_id: str) -> bool:
    org = await db.organisations.find_one({"_id": ObjectId(org_id)}, {"status": 1})
    return bool(org) and org["status"] == "verified"


@router.get("/stock", response_model=PublicStockOut)
async def public_stock(limit: int = Query(24, ge=1, le=200)):
    docs = await db.listings.find({"status": "live", "deleted_at": None}).sort("updated_at", -1).limit(1000).to_list(1000)
    listings = [Listing.from_mongo(d) for d in docs]
    ids = list({ObjectId(l.org_id) for l in listings})
    verified = {str(o["_id"]) async for o in db.organisations.find({"_id": {"$in": ids}, "status": "verified"}, {"_id": 1})}
    cards = [PublicStockCard(**_card_fields(l)) for l in listings if l.org_id in verified]
    return PublicStockOut(items=cards[:limit])


@router.get("/stock/{lot_id}", response_model=PublicLotOut)
async def public_lot(lot_id: str):
    l = Listing.from_mongo(await db.listings.find_one({"lot_id": lot_id, "status": "live", "deleted_at": None}))
    if not l or not await _supplier_verified(l.org_id):
        raise HTTPException(status_code=404, detail="This lot is not available.")
    return PublicLotOut(**_card_fields(l), voltage=l.voltage, capacity=l.capacity, specifications=_public_specs(l),
                        recoverable_materials=l.recoverable_materials, suitable_recycler=l.suitable_recycler,
                        safety_notes=l.safety_notes, photo_ids=l.photo_ids)


_thumbs: OrderedDict[str, bytes] = OrderedDict()


@router.get("/photos/{photo_id}", response_class=Response, responses={200: {"content": {"image/jpeg": {}}}})
async def public_photo(photo_id: str, w: int = Query(480, ge=100, le=1600)):
    """Serves a photo only while its listing is live and its supplier is verified."""
    photo = await db.listing_photos.find_one({"photo_id": photo_id, "is_deleted": False})
    listing = photo and await db.listings.find_one({"_id": ObjectId(photo["listing_id"]), "status": "live", "deleted_at": None, "photo_ids": photo_id}, {"org_id": 1})
    if not listing or not await _supplier_verified(listing["org_id"]):
        raise HTTPException(status_code=404, detail="Photo not found.")
    width = 480 if w <= 480 else 1200
    key = f"{photo_id}:{width}"
    if key not in _thumbs:
        try:
            data = await storage.get_object(photo["storage_path"])
        except Exception:
            raise HTTPException(status_code=502, detail="We could not load the photo. Please try again.")

        def shrink() -> bytes:
            img = Image.open(io.BytesIO(data)).convert("RGB")
            img.thumbnail((width, width))
            out = io.BytesIO()
            img.save(out, format="JPEG", quality=72, optimize=True)
            return out.getvalue()

        _thumbs[key] = await asyncio.to_thread(shrink)
        while len(_thumbs) > 300:
            _thumbs.popitem(last=False)
    return Response(content=_thumbs[key], media_type="image/jpeg", headers={"Cache-Control": "public, max-age=3600"})


# ---------- sample stock ----------

SAMPLE_VERSION = 2  # Delhi NCR only
SAMPLE_ADDRESS = "Sample record, not a real address"
SAMPLE_ORGS = [
    ("north", "R9 Sample Supplier (Delhi)", "aggregator", "Delhi", "Delhi", "110020"),
    ("west", "R9 Sample Supplier (Noida)", "scrap_dealer", "Noida", "Uttar Pradesh", "201301"),
    ("south", "R9 Sample Supplier (Gurugram)", "collector", "Gurugram", "Haryana", "122001"),
    ("east", "R9 Sample Supplier (Ghaziabad)", "oem", "Ghaziabad", "Uttar Pradesh", "201001"),
]
# key, org, battery_type, brand, units, weight, weight_unit, voltage, capacity, condition, title, (min, max, basis), (pickup city, state, pincode)
SAMPLE_LOTS = [
    ("s01", "north", "lead_acid_automotive", "Exide", 120, 1.8, "tons", "12 V", "35-80 Ah", "used", "Used Exide car batteries, mixed sizes, 120 units", (88, 96, "per_kg"), ("Delhi", "Delhi", "110064")),
    ("s02", "east", "lead_acid_automotive", "Amaron", 60, 1100, "kg", "12 V", "100-150 Ah", "end_of_life", "End-of-life Amaron truck batteries, 60 units", (86, 94, "per_kg"), ("Ghaziabad", "Uttar Pradesh", "201001")),
    ("s03", "north", "lead_acid_inverter", "Luminous", 45, 2.4, "tons", "12 V", "150 Ah", "used", "Used Luminous tubular inverter batteries, 150 Ah, 45 units", (92, 100, "per_kg"), ("Delhi", "Delhi", "110041")),
    ("s04", "south", "lead_acid_inverter", "Exide", 80, 4.2, "tons", "12 V", "150-200 Ah", "end_of_life", "End-of-life Exide inverter batteries, 80 units", (90, 98, "per_kg"), ("Gurugram", "Haryana", "122001")),
    ("s05", "east", "lead_acid_inverter", "Okaya", 25, 1300, "kg", "12 V", "180 Ah", "damaged", "Damaged Okaya tall tubular batteries, cracked cases, 25 units", (80, 88, "per_kg"), ("Meerut", "Uttar Pradesh", "250001")),
    ("s06", "west", "lead_acid_ups", "Quanta", 300, 750, "kg", "12 V", "7 Ah", "used", "Used Quanta 12 V 7 Ah UPS batteries, 300 units", (82, 90, "per_kg"), ("Noida", "Uttar Pradesh", "201301")),
    ("s07", "south", "lead_acid_ups", "Exide Powersafe", 48, 2.9, "tons", "12 V", "100 Ah", "end_of_life", "End-of-life Exide Powersafe UPS bank batteries, 100 Ah, 48 units", (84, 92, "per_kg"), ("Faridabad", "Haryana", "121001")),
    ("s08", "north", "li_ion_laptop", "Mixed (Dell, HP, Lenovo)", 900, 280, "kg", "10.8-14.8 V", "", "end_of_life", "End-of-life laptop battery packs, mixed brands, 900 units", (140, 190, "per_kg"), ("Delhi", "Delhi", "110020")),
    ("s09", "north", "lead_acid_automotive", "Mixed", 160, 5.2, "tons", "12 V", "100-130 Ah", "end_of_life", "End-of-life e-rickshaw lead-acid batteries, 12 V, 160 units", (88, 96, "per_kg"), ("Bahadurgarh", "Haryana", "124507")),
    ("s10", "west", "li_ion_phone", "Mixed", 5000, 220, "kg", "3.7-3.85 V", "2-5 Ah", "end_of_life", "End-of-life mobile phone batteries, mixed brands, 220 kg", (150, 210, "per_kg"), ("Noida", "Uttar Pradesh", "201301")),
    ("s11", "south", "lead_acid_inverter", "Mixed (Su-Kam, Microtek)", 35, 1.9, "tons", "12 V", "150 Ah", "used", "Used Su-Kam and Microtek inverter batteries, 150 Ah, 35 units", (90, 98, "per_kg"), ("Sonipat", "Haryana", "131001")),
    ("s12", "north", "li_ion_ev", "", 40, 1.2, "tons", "48-60 V", "30-100 Ah", "used", "Used e-rickshaw lithium battery packs, 48-60 V, 40 units", (160, 230, "per_kg"), ("Delhi", "Delhi", "110041")),
    ("s13", "east", "li_ion_ev", "", 18, 360, "kg", "60 V", "30 Ah", "factory_reject", "Factory-reject electric scooter battery packs, 60 V 30 Ah, 18 units", (220, 300, "per_kg"), ("Greater Noida", "Uttar Pradesh", "201306")),
    ("s14", "south", "li_ion_power_tool", "Bosch", 400, 240, "kg", "18 V", "2-5 Ah", "end_of_life", "End-of-life Bosch 18 V power tool battery packs, 400 units", (150, 200, "per_kg"), ("Gurugram", "Haryana", "122001")),
    ("s15", "west", "lead_acid_automotive", "Mixed (Exide, SF Sonic)", 500, 1.1, "tons", "12 V", "5-9 Ah", "damaged", "Damaged two-wheeler batteries, 12 V 5-9 Ah, 500 units", (78, 88, "per_kg"), ("Faridabad", "Haryana", "121001")),
]
IMAGE_DIR = Path(__file__).parent / "sample_images"
_FLAG = {"_id": "sample_data"}


async def _sample_history(listing_id: str, at) -> None:
    steps = [(None, "draft", "Sample lot created"), ("draft", "in_review", "Submitted for review"), ("in_review", "live", "Approved")]
    await db.status_history.insert_many([{
        "entity_type": "listing", "entity_id": listing_id, "from_status": a, "to_status": b, "reason": note, "internal_note": "R9 sample data",
        "actor_user_id": "system", "actor_email": "R9 sample data", "actor_role": "system", "at": at + timedelta(seconds=i), "is_sample": True,
    } for i, (a, b, note) in enumerate(steps)])


async def _sample_photo(btype: str, listing_id: str, org_id: str, at) -> str:
    jpeg, width, height = await asyncio.to_thread(_process_image, (IMAGE_DIR / f"{btype}.jpg").read_bytes())
    stored = await storage.put_object(f"{storage.APP_NAME}/listing-photos/{uuid.uuid4().hex}.jpg", jpeg, "image/jpeg")
    photo_id = secrets.token_urlsafe(16)
    await db.listing_photos.insert_one({
        "photo_id": photo_id, "listing_id": listing_id, "org_id": org_id, "storage_path": stored["path"], "size": len(jpeg),
        "width": width, "height": height, "is_deleted": False, "uploaded_by_user_id": "system", "created_at": at, "is_sample": True})
    return photo_id


async def seed_sample_data(force: bool = False) -> dict:
    """Idempotent: creates or refreshes only records flagged is_sample (matched by sample_key). Never touches real records."""
    flag = await db.settings.find_one(_FLAG)
    if not force and flag and (flag.get("state") == "removed" or flag.get("version") == SAMPLE_VERSION):
        return {"state": "skipped"}
    now = utcnow()
    orgs: dict[str, Organisation] = {}
    for key, name, org_type, city, state, pincode in SAMPLE_ORGS:
        lat, lng, precision = lookup_pincode(pincode)
        match = {"sample_key": key, "is_sample": True}
        place = {"name": name, "org_type": org_type, "address": SAMPLE_ADDRESS, "city": city, "state": state, "pincode": pincode,
                 "lat": lat, "lng": lng, "geo_precision": precision, "updated_at": now}
        if await db.organisations.find_one(match, {"_id": 1}):
            await db.organisations.update_one(match, {"$set": place})
        else:
            org = Organisation(
                kind="supplier", user_id=f"sample:{key}", email=f"sample-{key}@r9.internal", contact_person="R9 team", mobile="0000000000",
                gstin="SAMPLE", pan="SAMPLE", checks=Checks(gstin_format_ok=False, pan_format_ok=False, pan_matches_gstin=False, checked_at=now),
                materials=[], status="verified", created_at=now, is_sample=True, **place)
            await db.organisations.insert_one({**org.to_mongo(), "sample_key": key})
        orgs[key] = Organisation.from_mongo(await db.organisations.find_one(match))
    created = updated = 0
    for i, (key, org_key, btype, brand, units, weight, wunit, voltage, capacity, condition, title, price, place) in enumerate(SAMPLE_LOTS):
        org = orgs[org_key]
        lat, lng, precision = lookup_pincode(place[2])
        at = now - timedelta(hours=3 * (len(SAMPLE_LOTS) - i))
        match = {"sample_key": key, "is_sample": True}
        existing = await db.listings.find_one(match)
        l = Listing(
            lot_id=existing["lot_id"] if existing else await next_lot_id(), org_id=org.id, supplier_user_id=org.user_id,
            source_type=org.org_type, status=existing["status"] if existing else "live",
            battery_type=btype, category=category_of(btype), brand=brand, quantity_units=units, quantity_weight=weight, weight_unit=wunit,
            voltage=voltage, capacity=capacity, condition=condition, title=title, photo_ids=existing["photo_ids"] if existing else [],
            hide_source=bool(existing and existing.get("hide_source")),
            extra_specifications=[SpecRow(label="Chemistry", value=REFERENCE[btype]["chemistry"])],
            private=ListingPrivate(pickup=Pickup(same_as_registered=False, confirmed=True, address=SAMPLE_ADDRESS, city=place[0], state=place[1],
                                                 pincode=place[2], lat=lat, lng=lng, geo_precision=precision)),
            indicative_price=PriceRange(min=price[0], max=price[1], basis=price[2]),
            card_ready=True, submitted_at=at, created_at=existing["created_at"] if existing else at, updated_at=at, is_sample=True)
        fill_card_defaults(l)
        doc = {**l.to_mongo(), "sample_key": key, "sample_image": btype}
        if existing:
            doc.pop("allocated_units"), doc.pop("allocated_kg")
            listing_id = str(existing["_id"])
            if existing.get("sample_image") != btype:
                for old in existing["photo_ids"]:
                    await db.listing_photos.update_one({"photo_id": old, "is_sample": True}, {"$set": {"is_deleted": True}})
                doc["photo_ids"] = [await _sample_photo(btype, listing_id, org.id, at)]
            await db.listings.update_one({"_id": existing["_id"], "is_sample": True}, {"$set": doc})
            updated += 1
        else:
            res = await db.listings.insert_one(doc)
            listing_id = str(res.inserted_id)
            await db.listings.update_one({"_id": res.inserted_id}, {"$set": {"photo_ids": [await _sample_photo(btype, listing_id, org.id, at)]}})
            await _sample_history(listing_id, at)
            created += 1
    await db.settings.update_one(_FLAG, {"$set": {"state": "seeded", "version": SAMPLE_VERSION, "updated_at": utcnow()}}, upsert=True)
    return {"state": "seeded", "created_listings": created, "updated_listings": updated}


class SampleDataOut(BaseModel):
    state: str
    sample_listings: int
    sample_suppliers: int
    sample_requests: int = 0
    sample_requirements: int = 0


async def _summary() -> SampleDataOut:
    flag = await db.settings.find_one(_FLAG)
    return SampleDataOut(state=flag["state"] if flag else "not_seeded",
                         sample_listings=await db.listings.count_documents({"is_sample": True}),
                         sample_suppliers=await db.organisations.count_documents({"is_sample": True, "kind": "supplier"}),
                         sample_requests=await db.requests.count_documents({"is_sample": True}),
                         sample_requirements=await db.requirements.count_documents({"is_sample": True}))


@admin_router.get("", response_model=SampleDataOut)
async def sample_status():
    return await _summary()


@admin_router.post("/remove", response_model=SampleDataOut)
async def remove_sample_data(user=Depends(require_role("admin"))):
    """Deletes ONLY records flagged is_sample: true."""
    only_samples = {"is_sample": True}
    import pipeline
    await pipeline.release_sample_allocations(user)
    for collection in ("listings", "listing_photos", "status_history", "organisations", "requests", "requirements", "allocations"):
        await db[collection].delete_many(only_samples)
    await db.settings.update_one(_FLAG, {"$set": {"state": "removed", "updated_at": utcnow()}}, upsert=True)
    return await _summary()


@admin_router.post("/seed", response_model=SampleDataOut)
async def add_sample_data():
    try:
        await seed_sample_data(force=True)
        import pipeline
        await pipeline.seed_sample_requests()
    except Exception as exc:
        logger.error("sample seed failed: %s", exc)
        raise HTTPException(status_code=502, detail="Could not add the sample stock. Please try again.")
    return await _summary()
