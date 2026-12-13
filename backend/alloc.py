"""Allocation of lot quantities to buyer requests. All quantity checks live here so no path can over-allocate."""
from datetime import datetime
from typing import Literal, Optional

from bson import ObjectId
from fastapi import HTTPException

from core import BaseDocument, db, utcnow
from listings import Listing, record_listing_status, used_fraction

Basis = Literal["units", "kg"]
EPS = 1e-6


class Allocation(BaseDocument):
    request_id: str
    request_code: str
    listing_id: str
    lot_id: str
    supplier_org_id: str
    buyer_org_id: str
    quantity: float
    basis: Basis
    status: Literal["active", "released", "sold"]
    created_at: datetime
    updated_at: datetime
    created_by: str
    is_sample: bool = False


def basis_of(r) -> Basis:
    return "units" if r.quantity_units else "kg"


def requested_quantity(r) -> float:
    return r.quantity_units if r.quantity_units else (r.quantity_weight or 0) * (1000 if r.weight_unit == "tons" else 1)


def lot_total(l: Listing, basis: Basis) -> float:
    if basis == "units":
        return l.quantity_units or 0
    return (l.quantity_weight or 0) * (1000 if l.weight_unit == "tons" else 1)


def available(l: Listing, basis: Basis) -> Optional[float]:
    """Free quantity in this unit. None means the lot has no quantity in this unit and needs a manual check."""
    total = lot_total(l, basis)
    return round(max(0.0, total * (1 - used_fraction(l))), 3) if total else None


def quantity_label(quantity: float, basis: Basis) -> str:
    if basis == "units":
        return f"{quantity:g} {'unit' if quantity == 1 else 'units'}"
    if quantity >= 1000:
        return f"{quantity / 1000:g} {'ton' if quantity == 1000 else 'tons'}"
    return f"{quantity:g} kg"


async def covered(request_ids: list[str]) -> dict[str, float]:
    rows = db.allocations.aggregate([{"$match": {"request_id": {"$in": request_ids}, "status": {"$in": ["active", "sold"]}}},
                                     {"$group": {"_id": "$request_id", "q": {"$sum": "$quantity"}}}])
    return {row["_id"]: round(row["q"], 3) async for row in rows}


async def take(listing_id: str, request, quantity: float, actor) -> Allocation:
    """Reserves quantity from a live lot. Atomic: fails if the lot changed since it was read."""
    basis = basis_of(request)
    l = Listing.from_mongo(await db.listings.find_one({"_id": ObjectId(listing_id), "status": "live", "deleted_at": None}))
    if not l:
        raise HTTPException(status_code=409, detail="A chosen lot is no longer live. Suggest lots again.")
    free = available(l, basis)
    if free is None:
        raise HTTPException(status_code=409, detail=f"Lot {l.lot_id} has no quantity in {basis}. It needs a manual check.")
    if quantity <= 0 or quantity > free + EPS:
        raise HTTPException(status_code=409, detail=f"Lot {l.lot_id} has only {quantity_label(free, basis)} free. Reduce the quantity or suggest lots again.")
    field = "allocated_units" if basis == "units" else "allocated_kg"
    full = quantity >= free - EPS
    unchanged = {"_id": ObjectId(l.id), "status": "live", "allocated_units": l.allocated_units, "allocated_kg": l.allocated_kg,
                 "quantity_units": l.quantity_units, "quantity_weight": l.quantity_weight, "weight_unit": l.weight_unit}
    if not l.allocated_units and not l.allocated_kg:  # older lots have no counters stored yet
        unchanged = {k: v for k, v in unchanged.items() if not k.startswith("allocated")} | {"allocated_units": {"$in": [0, None]}, "allocated_kg": {"$in": [0, None]}}
    done = await db.listings.update_one(unchanged, {"$set": {field: round(getattr(l, field) + quantity, 3), "status": "reserved" if full else "live", "updated_at": utcnow()}})
    if not done.modified_count:
        raise HTTPException(status_code=409, detail=f"Lot {l.lot_id} was just changed by another allocation. Suggest lots again.")
    now = utcnow()
    a = Allocation(request_id=request.id, request_code=request.request_id, listing_id=l.id, lot_id=l.lot_id, supplier_org_id=l.org_id,
                   buyer_org_id=request.buyer_org_id, quantity=round(quantity, 3), basis=basis, status="active", created_at=now, updated_at=now,
                   created_by=actor.email, is_sample=l.is_sample or getattr(request, "is_sample", False))
    a.id = str((await db.allocations.insert_one(a.to_mongo())).inserted_id)
    await record_listing_status(l, "live", "reserved" if full else "live",
                                actor, "Reserved for a buyer request" if full else "Part of this lot reserved for a buyer request", f"{request.request_id}: {quantity_label(quantity, basis)}")
    return a


async def _finish(a: Allocation, status: str) -> bool:
    done = await db.allocations.update_one({"_id": ObjectId(a.id), "status": "active"}, {"$set": {"status": status, "updated_at": utcnow()}})
    return bool(done.modified_count)


async def give_back(a: Allocation, actor, why: str) -> None:
    """Releases one active allocation and returns a Reserved lot to Live."""
    if not await _finish(a, "released"):
        return
    field = "allocated_units" if a.basis == "units" else "allocated_kg"
    await db.listings.update_one({"_id": ObjectId(a.listing_id)}, {"$inc": {field: -a.quantity}, "$set": {"updated_at": utcnow()}})
    was = await db.listings.find_one_and_update({"_id": ObjectId(a.listing_id), "status": "reserved"}, {"$set": {"status": "live"}})
    l = Listing.from_mongo(await db.listings.find_one({"_id": ObjectId(a.listing_id)}))
    if l:
        await record_listing_status(l, "reserved" if was else l.status, l.status, actor, "Reservation released", f"{a.request_code}: {why}")


async def sell(a: Allocation, actor) -> None:
    """Marks an allocation sold: the whole lot becomes Sold, or a partly allocated lot gets smaller."""
    if not await _finish(a, "sold"):
        return
    l = Listing.from_mongo(await db.listings.find_one({"_id": ObjectId(a.listing_id)}))
    if not l:
        return
    share = min(1.0, a.quantity / lot_total(l, a.basis)) if lot_total(l, a.basis) else 1.0
    field = "allocated_units" if a.basis == "units" else "allocated_kg"
    change = {field: round(max(0.0, getattr(l, field) - a.quantity), 3), "updated_at": utcnow()}
    whole = share >= 1 - EPS
    if whole:
        change["status"] = "sold"
    else:
        keep = 1 - share
        change["quantity_units"] = round(l.quantity_units * keep, 3) if l.quantity_units else l.quantity_units
        change["quantity_weight"] = round(l.quantity_weight * keep, 3) if l.quantity_weight else l.quantity_weight
    await db.listings.update_one({"_id": ObjectId(l.id)}, {"$set": change})
    await record_listing_status(l, l.status, "sold" if whole else l.status, actor, "Sold through R9" if whole else "Part of this lot sold through R9",
                                f"{a.request_code}: {quantity_label(a.quantity, a.basis)}")


async def active_for(request_id: str) -> list[Allocation]:
    return [Allocation.from_mongo(d) for d in await db.allocations.find({"request_id": request_id, "status": "active"}).to_list(500)]


async def release_request(request_id: str, actor, why: str) -> None:
    for a in await active_for(request_id):
        await give_back(a, actor, why)


async def sell_request(request_id: str, actor) -> None:
    for a in await active_for(request_id):
        await sell(a, actor)
