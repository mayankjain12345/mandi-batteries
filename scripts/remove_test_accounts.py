"""Removes records of the four named test accounts by exact _id. Dry run unless APPLY=1."""
import os
import sys
from collections import Counter

from bson import ObjectId
from dotenv import load_dotenv
from pymongo import MongoClient

load_dotenv("/app/backend/.env")
db = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
APPLY = os.environ.get("APPLY") == "1"
TEST_EMAILS = ["test-supplier@r9test.in", "test-supplier2@r9test.in", "test-buyer@r9test.in", "test-admin@r9test.in"]
COLLS = ["users", "organisations", "listings", "listing_photos", "assistant_conversations", "requests",
         "requirements", "allocations", "internal_notes", "status_history", "sessions"]


def both(ids):
    out = set()
    for i in ids:
        out.add(i)
        out.add(str(i))
        if isinstance(i, str) and ObjectId.is_valid(i):
            out.add(ObjectId(i))
    return list(out)


def find(coll, q):
    return list(db[coll].find(q))


users = find("users", {"email": {"$in": TEST_EMAILS}})
assert len(users) <= 4 and all(u["email"] in TEST_EMAILS for u in users)
uids = both([u["_id"] for u in users])
orgs = find("organisations", {"user_id": {"$in": uids}})
oids = both([o["_id"] for o in orgs])
listings = find("listings", {"$or": [{"org_id": {"$in": oids}}, {"supplier_user_id": {"$in": uids}}]})
lids = both([l["_id"] for l in listings])
requests = find("requests", {"$or": [{"buyer_org_id": {"$in": oids}}, {"buyer_user_id": {"$in": uids}}]})
rids = both([r["_id"] for r in requests])
requirements = find("requirements", {"$or": [{"buyer_org_id": {"$in": oids}}, {"buyer_user_id": {"$in": uids}}]})
qids = both([r["_id"] for r in requirements])
entity_ids = oids + lids + rids + qids + uids

plan = {
    "users": users,
    "organisations": orgs,
    "listings": listings,
    "listing_photos": find("listing_photos", {"$or": [{"org_id": {"$in": oids}}, {"listing_id": {"$in": lids}}, {"uploaded_by_user_id": {"$in": uids}}]}),
    "assistant_conversations": find("assistant_conversations", {"$or": [{"org_id": {"$in": oids}}, {"listing_id": {"$in": lids}}]}),
    "requests": requests,
    "requirements": requirements,
    "allocations": find("allocations", {"$or": [{"request_id": {"$in": rids}}, {"listing_id": {"$in": lids}}, {"buyer_org_id": {"$in": oids}}, {"supplier_org_id": {"$in": oids}}]}),
    "internal_notes": find("internal_notes", {"$or": [{"author_user_id": {"$in": uids}}, {"entity_id": {"$in": entity_ids}}]}),
    "status_history": find("status_history", {"entity_id": {"$in": entity_ids}}),
    "sessions": find("sessions", {"user_id": {"$in": uids}}),
}

kept_sample = {c: [d for d in docs if d.get("is_sample")] for c, docs in plan.items()}
plan = {c: [d for d in docs if not d.get("is_sample")] for c, docs in plan.items()}
print("is_sample records linked to test accounts, KEPT untouched:", {c: len(v) for c, v in kept_sample.items() if v})
sample_listing_ids = both([l["_id"] for l in db.listings.find({"is_sample": True})])
sample_state = lambda: sorted((l["lot_id"], l["status"], l.get("quantity_units"), l.get("quantity_weight"), l.get("allocated_units", 0), l.get("allocated_kg", 0)) for l in db.listings.find({"is_sample": True}))
before_sample_state = sample_state()

print("MODE:", "APPLY" if APPLY else "DRY RUN")
print("test users:", [(u["email"], str(u["_id"])) for u in users])
print("test orgs:", [(o["name"], o["kind"], str(o["_id"])) for o in orgs])
problems = []
before = {}
for c in COLLS:
    docs = plan[c]
    total = db[c].count_documents({})
    sample = db[c].count_documents({"is_sample": True})
    before[c] = (total, sample, total - len(docs))
    flagged = [d["_id"] for d in docs if d.get("is_sample")]
    if flagged:
        problems.append(f"{c}: {len(flagged)} candidates are is_sample")
    print(f"{c:24} total {total:4} | sample {sample:3} | to delete {len(docs):4} | to keep {total - len(docs):4}")

# cross-checks: nothing in the plan may touch sample lots or non-test actors' own records
for a in plan["allocations"]:
    if a["listing_id"] in sample_listing_ids and a.get("status") not in ("released", "cancelled", "removed"):
        problems.append(f"allocation {a['_id']} status={a.get('status')} still holds sample lot {a.get('lot_id')}")
print("allocation statuses in plan:", dict(Counter(a.get("status") for a in plan["allocations"])))
print("allocations in plan on sample lots:", sum(a["listing_id"] in sample_listing_ids for a in plan["allocations"]),
      "| on test lots:", sum(a["listing_id"] in lids for a in plan["allocations"]))
other = [a for a in plan["allocations"] if a["request_id"] not in rids]
print("allocations in plan belonging to NON-test requests (on test lots):", [(a.get("request_code"), a.get("status"), a.get("is_sample")) for a in other])
notes_real_author = [n for n in plan["internal_notes"] if n["author_user_id"] not in uids]
notes_on_other = Counter(n["entity_type"] for n in plan["internal_notes"] if n["entity_id"] not in entity_ids)
print("notes in plan written by a non-test author:", [(n["author_email"], n["entity_type"]) for n in notes_real_author])
print("notes in plan written by test accounts on non-test records:", dict(notes_on_other))
hist_sample = db.status_history.count_documents({"entity_id": {"$in": sample_listing_ids}, "actor_user_id": {"$in": uids}})
hist_other = db.status_history.count_documents({"entity_id": {"$nin": entity_ids + sample_listing_ids}, "actor_user_id": {"$in": uids}})
print("KEPT (not deleted): history lines on sample lots made by test accounts:", hist_sample)
print("KEPT (not deleted): history lines on other non-test records made by test accounts:", hist_other)
refs = db.requests.count_documents({"_id": {"$nin": [r["_id"] for r in requests]}, "listing_id": {"$in": lids}})
print("non-test requests pointing at test lots:", refs)
photos = [p["storage_path"] for p in plan["listing_photos"] if p.get("storage_path")]
shared = db.listing_photos.count_documents({"_id": {"$nin": [p["_id"] for p in plan["listing_photos"]]}, "storage_path": {"$in": photos}})
print("stored photo objects to delete:", len(photos), "| shared with kept records:", shared)
if shared:
    problems.append("photo objects shared with kept records")
print("PROBLEMS:", problems or "none")
if problems or not APPLY:
    sys.exit(1 if problems else 0)

for c in COLLS:
    deleted = sum(db[c].delete_one({"_id": d["_id"]}).deleted_count for d in plan[c])
    total = db[c].count_documents({})
    sample = db[c].count_documents({"is_sample": True})
    ok = total == before[c][2] and sample == before[c][1]
    print(f"{c:24} deleted {deleted:4} | after total {total:4} (expected {before[c][2]}) | sample {sample:3} (was {before[c][1]}) | {'OK' if ok else 'MISMATCH'}")
after = sample_state()
print("sample lots unchanged:", after == before_sample_state, "| all live:", all(s[1] == "live" for s in after), "| count:", len(after))
print("remaining users:", db.users.count_documents({}), "| remaining test users:", db.users.count_documents({"email": {"$in": TEST_EMAILS}}))
