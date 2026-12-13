# cancel the open request R9-REQ-000042 left by my phase3 regression run
import os, sys
sys.path.insert(0, "/app/backend/tests")
os.environ.setdefault("REACT_APP_BACKEND_URL", open("/app/frontend/.env").read().split("REACT_APP_BACKEND_URL=")[1].split()[0])
import test_r9_phase4_pipeline as t
b = t._sess("test-buyer@r9test.in")
x = [r for r in b.get(f"{t.API}/buyer/requests").json()["requests"] if r["request_id"] == "R9-REQ-000042"][0]
print(b.post(f"{t.API}/buyer/requests/{x['id']}/cancel").status_code)
