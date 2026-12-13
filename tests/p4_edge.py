# Edge checks: over-cover beyond requested quantity, zero item mixed, sold lot buyer view, requirement labels in My requests
import os, sys, json
sys.path.insert(0, "/app/backend/tests")
os.environ.setdefault("REACT_APP_BACKEND_URL", open("/app/frontend/.env").read().split("REACT_APP_BACKEND_URL=")[1].split()[0])
import test_r9_phase4_pipeline as t
d = json.load(open("/tmp/p4ui.json"))
T = {"sup": t._sess("test-supplier@r9test.in"), "buy": t._sess("test-buyer@r9test.in"), "adm": t._sess("test-admin@r9test.in")}
F = d["F"]
r = t.new_req(T, F[1], quantity_weight=100, weight_unit="kg")
a = t.alloc(T, r["id"], [{"listing_id": F[0], "quantity": 1000}])
print("allocate 1000kg to a 100kg request ->", a.status_code, a.json().get("request", {}).get("covered_label") if a.ok else a.text)
b = T["buy"].get(f"{t.API}/buyer/requests/{r['id']}").json()["request"]
print("buyer coverage:", b["coverage"], b["coverage_text"])
print("F status:", t.adm_lot(T, F[0])["status"])
c = t.move(T, r["id"], "cancelled", "TEST cleanup")
print("cancel:", c.status_code, t.adm_lot(T, F[0])["status"])
r2 = t.new_req(T, F[1], quantity_weight=100, weight_unit="kg")
m = t.alloc(T, r2["id"], [{"listing_id": F[0], "quantity": 50}, {"listing_id": d["G"][0], "quantity": 0}])
print("mixed zero item ->", m.status_code, [x["lot_id"] for x in m.json().get("allocations", [])])
print("cancel r2:", t.move(T, r2["id"], "cancelled").status_code, t.adm_lot(T, F[0]).get("allocated_kg"))
s = T["buy"].get(f"{t.API}/buyer/stock/R9-BAT-000042").json()
print("sold lot buyer view:", s.get("status"), s.get("can_request"), s.get("quantity_units"), s.get("quantity_weight"))
mine = T["buy"].get(f"{t.API}/buyer/requests").json()
print("requirement labels:", sorted({x["status_label"] for x in mine["requirements"]}))
opens = [x["request_id"] + ":" + x["status"] + ":" + x["lot_id"] for x in mine["requests"] if x["status"] not in ("closed", "cancelled")]
print("open test-buyer requests:", opens)
