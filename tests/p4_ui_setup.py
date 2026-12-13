# Creates TEST lots E,F,G + a 2.5 ton request for UI testing. Prints JSON with ids and tokens.
import os, sys, json
sys.path.insert(0, "/app/backend/tests")
os.environ.setdefault("REACT_APP_BACKEND_URL", open("/app/frontend/.env").read().split("REACT_APP_BACKEND_URL=")[1].split()[0])
import test_r9_phase4_pipeline as t
T = {"sup": t._sess("test-supplier@r9test.in"), "buy": t._sess("test-buyer@r9test.in"), "adm": t._sess("test-admin@r9test.in")}
E = t.make_lot(T, "TEST_ P4 UI lot E", 100, 2, "tons")
F = t.make_lot(T, "TEST_ P4 UI lot F", 50, 1000, "kg")
G = t.make_lot(T, "TEST_ P4 UI lot G", 30)
r = t.new_req(T, E["lot_id"], quantity_weight=2.5, weight_unit="tons")
out = {"E": [E["id"], E["lot_id"]], "F": [F["id"], F["lot_id"]], "G": [G["id"], G["lot_id"]], "req": [r["id"], r["request_id"]],
       "tok": {k: v.headers["Authorization"][7:] for k, v in T.items()}}
json.dump(out, open("/tmp/p4ui.json", "w"))
print(json.dumps({k: v for k, v in out.items() if k != "tok"}))
