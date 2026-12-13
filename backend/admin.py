import re
from datetime import timedelta
from typing import Optional

from bson import ObjectId
from bson.errors import InvalidId
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from pymongo import ReturnDocument

from auth import CurrentUser, require_role
from core import AdminOrgOut, InternalNote, OrgKind, OrgStatus, StatusHistory, db, record_status, utcnow
from listings import AdminListingOut, Listing, admin_out

router = APIRouter(prefix="/admin", tags=["admin"], dependencies=[Depends(require_role("admin"))])
admin_user = require_role("admin")


class StatusCounts(BaseModel):
    total: int = 0
    pending: int = 0
    verified: int = 0
    rejected: int = 0


class DashboardOut(BaseModel):
    suppliers: StatusCounts
    buyers: StatusCounts
    new_signups_7_days: int
    recent_signups: list[AdminOrgOut]
    pending_suppliers: list[AdminOrgOut]
    pending_buyers: list[AdminOrgOut]
    listings_in_review: int
    listings_waiting: list[AdminListingOut]
    open_requests: int
    open_requirements: int
    requests_by_stage: dict[str, int] = {}


class OrgListOut(BaseModel):
    items: list[AdminOrgOut]
    total: int


class OrgDetailOut(BaseModel):
    organisation: AdminOrgOut
    history: list[StatusHistory]
    notes: list[InternalNote]


class RejectIn(BaseModel):
    reason: str


class NoteIn(BaseModel):
    text: str


def _oid(org_id: str) -> ObjectId:
    try:
        return ObjectId(org_id)
    except (InvalidId, TypeError):
        raise HTTPException(status_code=404, detail="Record not found.")


async def _orgs(query: dict, sort: list, limit: int, skip: int = 0) -> list[AdminOrgOut]:
    docs = await db.organisations.find(query).sort(sort).skip(skip).limit(limit).to_list(limit)
    return [AdminOrgOut.from_mongo(d) for d in docs]


@router.get("/dashboard", response_model=DashboardOut)
async def dashboard():
    counts = {"supplier": StatusCounts(), "buyer": StatusCounts()}
    real = {"is_sample": {"$ne": True}}
    async for row in db.organisations.aggregate([{"$match": real}, {"$group": {"_id": {"kind": "$kind", "status": "$status"}, "n": {"$sum": 1}}}]):
        c = counts[row["_id"]["kind"]]
        setattr(c, row["_id"]["status"], row["n"])
        c.total += row["n"]
    week = await db.organisations.count_documents({**real, "created_at": {"$gt": utcnow() - timedelta(days=7)}})
    review = {"status": "in_review", "deleted_at": None, "is_sample": {"$ne": True}}
    return DashboardOut(
        suppliers=counts["supplier"], buyers=counts["buyer"], new_signups_7_days=week,
        recent_signups=await _orgs(real, [("created_at", -1)], 8),
        pending_suppliers=await _orgs({"kind": "supplier", "status": "pending"}, [("updated_at", 1)], 5),
        pending_buyers=await _orgs({"kind": "buyer", "status": "pending"}, [("updated_at", 1)], 5),
        listings_in_review=await db.listings.count_documents(review),
        open_requests=await db.requests.count_documents({"status": {"$in": ["new", "matching", "offer_sent", "confirmed"]}}),
        open_requirements=await db.requirements.count_documents({"status": {"$in": ["open", "sourcing"]}}),
        requests_by_stage={s: await db.requests.count_documents({"status": s}) for s in ("new", "matching", "offer_sent", "confirmed")},
        listings_waiting=await admin_out([Listing.from_mongo(d) for d in await db.listings.find(review).sort("submitted_at", 1).to_list(5)]),
    )


@router.get("/organisations", response_model=OrgListOut)
async def list_organisations(
    kind: Optional[OrgKind] = None, status: Optional[OrgStatus] = None, org_type: Optional[str] = None,
    city: Optional[str] = None, q: Optional[str] = None,
    oldest_first: bool = False, limit: int = Query(100, ge=1, le=500), skip: int = Query(0, ge=0),
):
    query: dict = {}
    if kind:
        query["kind"] = kind
    if status:
        query["status"] = status
    if org_type:
        query["org_type"] = org_type
    if city and city.strip():
        query["city"] = {"$regex": re.escape(city.strip()), "$options": "i"}
    if q and q.strip():
        rx = {"$regex": re.escape(q.strip()), "$options": "i"}
        query["$or"] = [{f: rx} for f in ("name", "contact_person", "email", "mobile", "gstin", "pan", "city")]
    total = await db.organisations.count_documents(query)
    sort = [("updated_at", 1)] if oldest_first else [("created_at", -1)]
    return OrgListOut(items=await _orgs(query, sort, limit, skip), total=total)


async def _detail(org_id: str) -> OrgDetailOut:
    org = AdminOrgOut.from_mongo(await db.organisations.find_one({"_id": _oid(org_id)}))
    if not org:
        raise HTTPException(status_code=404, detail="Record not found.")
    q = {"entity_type": "organisation", "entity_id": org_id}
    history = await db.status_history.find(q).sort("at", -1).to_list(200)
    notes = await db.internal_notes.find(q).sort("created_at", -1).to_list(500)
    return OrgDetailOut(organisation=org, history=[StatusHistory.from_mongo(h) for h in history],
                        notes=[InternalNote.from_mongo(n) for n in notes])


@router.get("/organisations/{org_id}", response_model=OrgDetailOut)
async def get_organisation(org_id: str):
    return await _detail(org_id)


async def _set_status(org_id: str, new_status: str, reason: Optional[str], user: CurrentUser) -> OrgDetailOut:
    before = await db.organisations.find_one_and_update(
        {"_id": _oid(org_id), "status": {"$ne": new_status}},
        {"$set": {"status": new_status, "rejection_reason": reason, "updated_at": utcnow()}},
        return_document=ReturnDocument.BEFORE,
    )
    if not before:
        if await db.organisations.find_one({"_id": _oid(org_id)}, {"_id": 1}):
            raise HTTPException(status_code=409, detail=f"This record is already {new_status}.")
        raise HTTPException(status_code=404, detail="Record not found.")
    await record_status(org_id, before["status"], new_status, user, reason)
    return await _detail(org_id)


@router.post("/organisations/{org_id}/verify", response_model=OrgDetailOut)
async def verify_organisation(org_id: str, user: CurrentUser = Depends(admin_user)):
    return await _set_status(org_id, "verified", None, user)


@router.post("/organisations/{org_id}/reject", response_model=OrgDetailOut)
async def reject_organisation(org_id: str, body: RejectIn, user: CurrentUser = Depends(admin_user)):
    reason = body.reason.strip()
    if len(reason) < 3:
        raise HTTPException(status_code=422, detail="Please write a reason for rejecting.")
    return await _set_status(org_id, "rejected", reason[:1000], user)


@router.post("/organisations/{org_id}/notes", response_model=InternalNote, status_code=201)
async def add_note(org_id: str, body: NoteIn, user: CurrentUser = Depends(admin_user)):
    text = body.text.strip()
    if not text:
        raise HTTPException(status_code=422, detail="Note cannot be empty.")
    if not await db.organisations.find_one({"_id": _oid(org_id)}, {"_id": 1}):
        raise HTTPException(status_code=404, detail="Record not found.")
    note = InternalNote(entity_type="organisation", entity_id=org_id, text=text[:4000],
                        author_user_id=user.id, author_email=user.email, created_at=utcnow())
    res = await db.internal_notes.insert_one(note.to_mongo())
    note.id = str(res.inserted_id)
    return note
