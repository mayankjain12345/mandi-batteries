import asyncio
import logging
import os
from contextlib import suppress

from fastapi import APIRouter, FastAPI
from pymongo import ASCENDING, DESCENDING, IndexModel
from starlette.middleware.cors import CORSMiddleware

from core import TEST_MODE, client, db
import admin
import assistant
import auth
import buyer
import pipeline
import listings
import orgs
import public
import storage
from constants import OPTIONS

OPTIONS.update(listings.LISTING_OPTIONS)
OPTIONS.update(buyer.BUYER_OPTIONS)

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")
logger = logging.getLogger(__name__)

# One entry per collection: every field a route filters, sorts or dedupes on.
INDEXES: dict[str, list[IndexModel]] = {
    "users": [IndexModel([("email", ASCENDING)], name="email", unique=True)],
    "sessions": [
        IndexModel([("token_hash", ASCENDING)], name="token_hash", unique=True),
        IndexModel([("expires_at", ASCENDING)], name="expires_ttl", expireAfterSeconds=0),
    ],
    "otp_codes": [
        IndexModel([("email", ASCENDING), ("created_at", DESCENDING)], name="email_created"),
        IndexModel([("created_at", ASCENDING)], name="created_ttl", expireAfterSeconds=3600),
    ],
    "organisations": [
        IndexModel([("user_id", ASCENDING)], name="user_id", unique=True),
        IndexModel([("kind", ASCENDING), ("status", ASCENDING), ("created_at", DESCENDING)], name="kind_status_created"),
        IndexModel([("status", ASCENDING), ("updated_at", ASCENDING)], name="status_updated"),
        IndexModel([("created_at", DESCENDING)], name="created_desc"),
    ],
    "status_history": [IndexModel([("entity_type", ASCENDING), ("entity_id", ASCENDING), ("at", DESCENDING)], name="entity_at")],
    "internal_notes": [IndexModel([("entity_type", ASCENDING), ("entity_id", ASCENDING), ("created_at", DESCENDING)], name="entity_created")],
    "listings": [
        IndexModel([("lot_id", ASCENDING)], name="lot_id", unique=True),
        IndexModel([("org_id", ASCENDING), ("status", ASCENDING), ("updated_at", DESCENDING)], name="org_status_updated"),
        IndexModel([("status", ASCENDING), ("submitted_at", ASCENDING)], name="status_submitted"),
        IndexModel([("updated_at", DESCENDING)], name="updated_desc"),
    ],
    "listing_photos": [
        IndexModel([("photo_id", ASCENDING)], name="photo_id", unique=True),
        IndexModel([("listing_id", ASCENDING)], name="listing_id"),
    ],
    "requests": [
        IndexModel([("request_id", ASCENDING)], name="request_id", unique=True),
        IndexModel([("buyer_org_id", ASCENDING), ("created_at", DESCENDING)], name="buyer_created"),
        IndexModel([("listing_id", ASCENDING)], name="listing_id"),
        IndexModel([("status", ASCENDING), ("created_at", DESCENDING)], name="status_created"),
    ],
    "requirements": [
        IndexModel([("requirement_id", ASCENDING)], name="requirement_id", unique=True),
        IndexModel([("buyer_org_id", ASCENDING), ("created_at", DESCENDING)], name="buyer_created"),
        IndexModel([("status", ASCENDING), ("created_at", DESCENDING)], name="status_created"),
    ],
    "allocations": [
        IndexModel([("request_id", ASCENDING), ("status", ASCENDING)], name="request_status"),
        IndexModel([("listing_id", ASCENDING), ("status", ASCENDING)], name="listing_status"),
        IndexModel([("supplier_org_id", ASCENDING)], name="supplier"),
    ],
    "assistant_conversations": [IndexModel([("listing_id", ASCENDING)], name="listing_id", unique=True)],
}


async def ensure_indexes() -> None:
    for collection, models in INDEXES.items():
        for model in models:
            try:
                await db[collection].create_indexes([model])
            except Exception as exc:
                logger.error("ensure_indexes(%s.%s): %s", collection, model.document["name"], exc)


app = FastAPI(title="R9 API", openapi_url="/api/openapi.json", docs_url="/api/docs", redoc_url=None)
api_router = APIRouter(prefix="/api")


@api_router.get("/")
async def root():
    return {"service": "R9", "status": "ok"}


api_router.include_router(auth.router)
api_router.include_router(orgs.meta_router)
api_router.include_router(orgs.make_org_router("supplier"))
api_router.include_router(orgs.make_org_router("buyer"))
api_router.include_router(admin.router)
api_router.include_router(listings.supplier_router)
api_router.include_router(assistant.router)
api_router.include_router(listings.admin_router)
api_router.include_router(listings.photos_router)
api_router.include_router(buyer.router)
api_router.include_router(pipeline.router)
api_router.include_router(public.router)
api_router.include_router(public.admin_router)
app.include_router(api_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get("CORS_ORIGINS", "*").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)


async def _seed() -> None:
    try:
        result = await public.seed_sample_data()
        if result["state"] != "skipped":
            logger.info("Sample stock: %s", result)
        more = await pipeline.seed_sample_requests()
        if more.get("created"):
            logger.info("Sample requests: %s", more)
    except Exception as exc:
        logger.error("Sample stock seeding failed (will retry on next start): %s", exc)


@app.on_event("startup")
async def startup():
    if TEST_MODE:
        logger.warning("TEST_MODE is ON: test emails accept a fixed sign-in code. Turn it off before real users join.")
    app.state.index_task = asyncio.create_task(ensure_indexes())
    try:
        await storage.init_storage()
    except Exception as exc:
        logger.error("Storage init failed: %s", exc)
    app.state.seed_task = asyncio.create_task(_seed())


@app.on_event("shutdown")
async def shutdown_db_client():
    app.state.index_task.cancel()
    with suppress(asyncio.CancelledError):
        await app.state.index_task
    client.close()
