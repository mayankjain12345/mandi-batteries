import hashlib
import hmac
import math
import secrets
from datetime import timedelta
from typing import Literal, Optional

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, EmailStr
from pymongo import ReturnDocument

from core import OTP_SECRET, TEST_CODE, db, is_admin_email, is_test_email, utcnow
from emailer import send_login_code

router = APIRouter(prefix="/auth", tags=["auth"])
bearer = HTTPBearer(auto_error=False)

CODE_TTL_SECONDS = 600
RESEND_WAIT_SECONDS = 45
MAX_WRONG_ATTEMPTS = 5
MAX_CODES_PER_HOUR = 8
SESSION_DAYS = 30


def _hash(value: str) -> str:
    return hmac.new(OTP_SECRET.encode(), value.encode(), hashlib.sha256).hexdigest()


class CurrentUser(BaseModel):
    id: str
    email: str
    role: Optional[Literal["admin", "supplier", "buyer"]] = None


class MeOut(BaseModel):
    email: str
    role: Optional[Literal["admin", "supplier", "buyer"]] = None
    has_organisation: bool = False
    organisation_status: Optional[str] = None


class EmailIn(BaseModel):
    email: EmailStr


class VerifyIn(BaseModel):
    email: EmailStr
    code: str


class RoleIn(BaseModel):
    role: Literal["supplier", "buyer"]


class CodeSentOut(BaseModel):
    ok: bool = True
    resend_after: int = RESEND_WAIT_SECONDS
    expires_in: int = CODE_TTL_SECONDS


class SessionOut(BaseModel):
    token: str
    user: MeOut


def _to_current(user: dict) -> CurrentUser:
    role = "admin" if is_admin_email(user["email"]) else user.get("role")
    return CurrentUser(id=str(user["_id"]), email=user["email"], role=role)


async def get_current_user(creds: Optional[HTTPAuthorizationCredentials] = Depends(bearer)) -> CurrentUser:
    if not creds or not creds.credentials:
        raise HTTPException(status_code=401, detail="Please sign in.")
    session = await db.sessions.find_one({"token_hash": _hash(creds.credentials), "expires_at": {"$gt": utcnow()}})
    if not session:
        raise HTTPException(status_code=401, detail="Your session has ended. Please sign in again.")
    user = await db.users.find_one({"_id": ObjectId(session["user_id"])})
    if not user:
        raise HTTPException(status_code=401, detail="Please sign in.")
    now = utcnow()
    expires = session["expires_at"] if session["expires_at"].tzinfo else session["expires_at"].replace(tzinfo=now.tzinfo)
    if expires - now < timedelta(days=SESSION_DAYS - 1):  # rolling: any activity renews the 30 days, written at most once a day
        await db.sessions.update_one({"_id": session["_id"]}, {"$set": {"expires_at": now + timedelta(days=SESSION_DAYS), "last_seen_at": now}})
    return _to_current(user)


def require_role(role: str):
    async def dep(user: CurrentUser = Depends(get_current_user)) -> CurrentUser:
        if user.role != role:
            raise HTTPException(status_code=403, detail="You do not have access to this area.")
        return user
    return dep


async def _me(user: CurrentUser) -> MeOut:
    org = None
    if user.role in ("supplier", "buyer"):
        org = await db.organisations.find_one({"user_id": user.id}, {"status": 1})
    return MeOut(email=user.email, role=user.role, has_organisation=bool(org), organisation_status=org["status"] if org else None)


@router.post("/request-code", response_model=CodeSentOut)
async def request_code(body: EmailIn):
    email = body.email.strip().lower()
    if is_test_email(email):
        return CodeSentOut()
    now = utcnow()
    last = await db.otp_codes.find_one({"email": email}, sort=[("created_at", -1)])
    if last:
        wait = RESEND_WAIT_SECONDS - (now - last["created_at"]).total_seconds()
        if wait > 0:
            secs = math.ceil(wait)
            raise HTTPException(status_code=429, detail={"message": f"Please wait {secs} seconds before asking for a new code.", "retry_after": secs})
    recent = await db.otp_codes.count_documents({"email": email, "created_at": {"$gt": now - timedelta(hours=1)}})
    if recent >= MAX_CODES_PER_HOUR:
        raise HTTPException(status_code=429, detail={"message": "Too many codes requested. Please try again after some time.", "retry_after": 600})
    code = f"{secrets.randbelow(10**6):06d}"
    await db.otp_codes.update_many({"email": email, "used": False}, {"$set": {"used": True}})
    res = await db.otp_codes.insert_one({
        "email": email, "code_hash": _hash(f"{email}:{code}"), "attempts": 0, "used": False,
        "created_at": now, "expires_at": now + timedelta(seconds=CODE_TTL_SECONDS),
    })
    try:
        email_id = await send_login_code(email, code)
    except HTTPException:
        await db.otp_codes.delete_one({"_id": res.inserted_id})
        raise
    await db.otp_codes.update_one({"_id": res.inserted_id}, {"$set": {"email_id": email_id, "sent_at": utcnow()}})
    return CodeSentOut()


async def _check_code(email: str, code: str) -> None:
    if is_test_email(email):
        if not hmac.compare_digest(code, TEST_CODE):
            raise HTTPException(status_code=400, detail="Wrong code. Please check and try again.")
        return
    now = utcnow()
    otp = await db.otp_codes.find_one({"email": email, "used": False, "expires_at": {"$gt": now}}, sort=[("created_at", -1)])
    if not otp:
        raise HTTPException(status_code=400, detail="This code has expired or was already used. Please ask for a new code.")
    if otp["attempts"] >= MAX_WRONG_ATTEMPTS:
        raise HTTPException(status_code=429, detail="Too many wrong tries. Please ask for a new code.")
    if not hmac.compare_digest(otp["code_hash"], _hash(f"{email}:{code}")):
        await db.otp_codes.update_one({"_id": otp["_id"]}, {"$inc": {"attempts": 1}})
        left = MAX_WRONG_ATTEMPTS - otp["attempts"] - 1
        if left <= 0:
            raise HTTPException(status_code=429, detail="Too many wrong tries. Please ask for a new code.")
        raise HTTPException(status_code=400, detail=f"Wrong code. You have {left} {'try' if left == 1 else 'tries'} left.")
    claimed = await db.otp_codes.find_one_and_update(
        {"_id": otp["_id"], "used": False, "attempts": {"$lt": MAX_WRONG_ATTEMPTS}}, {"$set": {"used": True}})
    if not claimed:
        raise HTTPException(status_code=400, detail="This code has expired or was already used. Please ask for a new code.")


@router.post("/verify-code", response_model=SessionOut)
async def verify_code(body: VerifyIn):
    email = body.email.strip().lower()
    code = body.code.strip()
    if not (len(code) == 6 and code.isdigit()):
        raise HTTPException(status_code=400, detail="Enter the 6-digit code from your email.")
    await _check_code(email, code)
    now = utcnow()
    user = await db.users.find_one_and_update(
        {"email": email},
        {"$setOnInsert": {"email": email, "role": None, "created_at": now}, "$set": {"last_login_at": now}},
        upsert=True, return_document=ReturnDocument.AFTER,
    )
    token = secrets.token_urlsafe(32)
    await db.sessions.insert_one({
        "token_hash": _hash(token), "user_id": str(user["_id"]), "created_at": now,
        "expires_at": now + timedelta(days=SESSION_DAYS),
    })
    return SessionOut(token=token, user=await _me(_to_current(user)))


@router.get("/me", response_model=MeOut)
async def me(user: CurrentUser = Depends(get_current_user)):
    return await _me(user)


@router.post("/role", response_model=MeOut)
async def choose_role(body: RoleIn, user: CurrentUser = Depends(get_current_user)):
    if user.role == "admin":
        raise HTTPException(status_code=403, detail="Admin accounts cannot register as a supplier or buyer.")
    if user.role and user.role != body.role:
        if await db.organisations.find_one({"user_id": user.id}, {"_id": 1}):
            raise HTTPException(status_code=409, detail="This email is already registered. One email can have only one role.")
    await db.users.update_one({"_id": ObjectId(user.id)}, {"$set": {"role": body.role}})
    user.role = body.role
    return await _me(user)


@router.post("/logout")
async def logout(creds: Optional[HTTPAuthorizationCredentials] = Depends(bearer)):
    if creds and creds.credentials:
        await db.sessions.delete_one({"token_hash": _hash(creds.credentials)})
    return {"ok": True}
