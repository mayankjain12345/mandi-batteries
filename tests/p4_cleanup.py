# Take down live TEST lots created in UI testing; cancel open TEST requests created by this run on TEST lots
import os, sys, json
sys.path.insert(0, "/app/backend/tests")
os.environ.setdefault("REACT_APP_BACKEND_URL", open("/app/frontend/.env").read().split("REACT_APP_BACKEND_URL=")[1].split()[0])
import test_r9_phase4_pipeline as t
adm = t._sess("test-admin@r9test.in")
T = {"adm": adm}
ids = {"R9-BAT-000035", "R9-BAT-000036", "R9-BAT-000037", "R9-BAT-000038", "R9-BAT-000039", "R9-BAT-000040", "R9-BAT-000041", "R9-BAT-000042"}
sup = t._sess("test-supplier@r9test.in")
for l in sup.get(f"{t.API}/supplier/listings").json()["items"]:
    if l["lot_id"] in ids:
        st = l["status"]
        if st in ("live", "reserved", "in_review"):
            r = adm.post(f"{t.API}/admin/listings/{l['id']}/status", json={"action": "take_down", "reason": "TEST cleanup phase 4"})
            st = f"{st} -> take_down {r.status_code} {r.json().get('listing', {}).get('status', r.text[:100])}"
        print(l["lot_id"], st)
reqs = adm.get(f"{t.API}/admin/requests").json()["requests"]
print("open requests on my lots:", [(r["request_id"], r["status"]) for r in reqs if r["lot_id"] in ids and r["status"] not in ("closed", "cancelled")])
print("public has TEST lots:", [i["lot_id"] for i in __import__("requests").get(f"{t.API}/public/stock?limit=200").json()["items"] if i["lot_id"] in ids])
print("my requests:", sorted(r["request_id"] + ":" + r["status"] for r in reqs if r["lot_id"] in ids))
