# R9 Phase 2: listings, photos, public stock privacy, admin listing workflow.
# Only touches TEST accounts and listings created by these tests (no deletes besides soft-deleting own draft).
import os
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL") or open("/app/frontend/.env").read().split("REACT_APP_BACKEND_URL=")[1].split()[0]
BASE_URL = BASE_URL.rstrip("/")
API = BASE_URL + "/api"
CODE = os.environ.get("TEST_CODE", "")
IMG = "/app/backend/sample_images/lead_acid_inverter.jpg"
CREATED = []

CARD_KEYS = {"lot_id", "title", "battery_type", "brand", "quantity_units", "quantity_weight", "weight_unit", "condition", "photo_id", "is_sample"}
LOT_KEYS = CARD_KEYS | {"voltage", "capacity", "specifications", "recoverable_materials", "suitable_recycler", "safety_notes", "photo_ids"}


def token(email):
    r = requests.post(f"{API}/auth/verify-code", json={"email": email, "code": CODE})
    assert r.status_code == 200, r.text
    return r.json()["token"]


@pytest.fixture(scope="module")
def T():
    return {k: token(f"test-{k}@r9test.in") for k in ("supplier", "buyer", "admin")}


def H(t):
    return {"Authorization": f"Bearer {t}"}


@pytest.fixture(scope="module")
def sup_org(T):
    r = requests.get(f"{API}/supplier/organisation", headers=H(T["supplier"]))
    assert r.status_code == 200, r.text
    return r.json()


def new_draft(T, **fields):
    r = requests.post(f"{API}/supplier/listings", headers=H(T["supplier"]))
    assert r.status_code == 201, r.text
    l = r.json()
    CREATED.append((l["id"], l["lot_id"]))
    assert l["lot_id"].startswith("R9-BAT-") and len(l["lot_id"]) == 13
    body = {"battery_type": "lead_acid_inverter", "brand": "TEST_Brand", "quantity_units": 10, "condition": "used",
            "voltage": "12 V", "capacity": "150 Ah", "title": "TEST_ inverter lot", "collection_note": "TEST secret collection note",
            "expected_price_amount": 99, "expected_price_basis": "per_kg", **fields}
    r = requests.put(f"{API}/supplier/listings/{l['id']}", headers=H(T["supplier"]), json=body)
    assert r.status_code == 200, r.text
    return r.json()


def upload(T, lid):
    with open(IMG, "rb") as f:
        r = requests.post(f"{API}/supplier/listings/{lid}/photos", headers=H(T["supplier"]), files={"file": ("a.jpg", f, "image/jpeg")})
    assert r.status_code == 201, r.text
    return r.json()["photo_id"]


def act(T, lid, action, reason=None, note=None):
    return requests.post(f"{API}/admin/listings/{lid}/status", headers=H(T["admin"]),
                         json={"action": action, "reason": reason, "internal_note": note})


def public_lots():
    r = requests.get(f"{API}/public/stock?limit=60")
    assert r.status_code == 200
    return r.json()["items"]


# ---- role / auth guards ----
class TestGuards:
    def test_supplier_endpoints(self, T):
        for path in ("/supplier/listings", "/supplier/listings/6b1e89ac615ea3c30218e8ed", "/supplier/listings/6b1e89ac615ea3c30218e8ed/conversation"):
            assert requests.get(API + path).status_code == 401
            assert requests.get(API + path, headers=H(T["buyer"])).status_code == 403
            assert requests.get(API + path, headers=H(T["admin"])).status_code == 403
        p = "/supplier/listings/6b1e89ac615ea3c30218e8ed/assistant/message"
        assert requests.post(API + p, json={"text": "hi"}).status_code == 401
        assert requests.post(API + p, json={"text": "hi"}, headers=H(T["buyer"])).status_code == 403
        assert requests.post(API + "/supplier/listings", headers=H(T["admin"])).status_code == 403

    def test_admin_endpoints(self, T):
        for path in ("/admin/listings", "/admin/sample-data"):
            assert requests.get(API + path).status_code == 401
            assert requests.get(API + path, headers=H(T["supplier"])).status_code == 403
            assert requests.get(API + path, headers=H(T["buyer"])).status_code == 403


# ---- public privacy ----
class TestPublicPrivacy:
    def test_stock_keys(self):
        items = public_lots()
        assert len(items) >= 8
        for it in items:
            assert set(it.keys()) == CARD_KEYS, set(it.keys()) ^ CARD_KEYS

    def test_lot_keys_and_specs(self):
        items = public_lots()
        r = requests.get(f"{API}/public/stock/{items[0]['lot_id']}")
        assert r.status_code == 200
        d = r.json()
        assert set(d.keys()) == LOT_KEYS, set(d.keys()) ^ LOT_KEYS
        labels = [s["label"] for s in d["specifications"]]
        assert "Source" not in labels and "How it was collected" not in labels
        txt = r.text.lower()
        for bad in ("org_id", "pickup", "expected_price", "indicative", "@", "pincode", "lat\"", "supplier_user_id"):
            assert bad not in txt, bad

    def test_no_source_rows_in_any_public_lot(self):
        # Regression: assistant-added extra_specifications row "Source" leaked collection info publicly
        for it in public_lots():
            d = requests.get(f"{API}/public/stock/{it['lot_id']}").json()
            for s in d["specifications"]:
                assert "source" not in s["label"].lower() and "collect" not in s["label"].lower(), (it["lot_id"], s)

    def test_unknown_lot_404(self):
        assert requests.get(f"{API}/public/stock/R9-BAT-999999").status_code == 404


# ---- full lifecycle ----
class TestLifecycle:
    def test_full_flow(self, T, sup_org):
        l = new_draft(T)
        lid, lot = l["id"], l["lot_id"]
        for k in ("indicative_price", "org_id", "supplier_user_id", "is_sample"):
            assert k not in l
        assert l["private"]["expected_price"]["amount"] == 99
        # submit without photo is blocked
        r = requests.post(f"{API}/supplier/listings/{lid}/submit", headers=H(T["supplier"]))
        assert r.status_code == 422 and "photo" in r.text.lower()
        pid = upload(T, lid)
        # photo access
        assert requests.get(f"{API}/photos/{pid}").status_code == 401
        assert requests.get(f"{API}/photos/{pid}", headers=H(T["buyer"])).status_code == 403
        assert requests.get(f"{API}/photos/{pid}", headers=H(T["supplier"])).status_code == 200
        assert requests.get(f"{API}/photos/{pid}", headers=H(T["admin"])).status_code == 200
        assert requests.get(f"{API}/public/photos/{pid}").status_code == 404
        r = requests.post(f"{API}/supplier/listings/{lid}/submit", headers=H(T["supplier"]))
        assert r.status_code == 200 and r.json()["status"] == "in_review", r.text
        # admin edit + indicative price
        r = requests.put(f"{API}/admin/listings/{lid}", headers=H(T["admin"]),
                         json={"brand": "TEST_Exide", "indicative_min": 80, "indicative_max": 90, "indicative_basis": "per_kg"})
        assert r.status_code == 200, r.text
        assert r.json()["listing"]["indicative_price"] == {"min": 80, "max": 90, "basis": "per_kg"}
        bad = requests.put(f"{API}/admin/listings/{lid}", headers=H(T["admin"]), json={"indicative_min": 90, "indicative_max": 80, "indicative_basis": "per_kg"})
        assert bad.status_code == 422
        s = requests.get(f"{API}/supplier/listings/{lid}", headers=H(T["supplier"])).json()
        assert "indicative_price" not in s["listing"] and s["listing"]["brand"] == "TEST_Exide"
        # in review queue / dashboard
        q = requests.get(f"{API}/admin/listings?status=in_review", headers=H(T["admin"])).json()
        assert any(i["id"] == lid for i in q["items"])
        dash = requests.get(f"{API}/admin/dashboard", headers=H(T["admin"])).json()
        print("dashboard keys", list(dash.keys()))
        # approve blocked when supplier not verified (temporarily reject TEST org)
        org_id = sup_org.get("id") or sup_org.get("organisation", {}).get("id")
        if sup_org.get("status", sup_org.get("organisation", {}).get("status")) == "verified":
            r = requests.post(f"{API}/admin/organisations/{org_id}/reject", headers=H(T["admin"]), json={"reason": "TEST temporary reject for approve-block test"})
            assert r.status_code == 200, r.text
        r = act(T, lid, "approve")
        assert r.status_code == 409 and "not verified" in r.text
        r = requests.post(f"{API}/admin/organisations/{org_id}/verify", headers=H(T["admin"]), json={})
        assert r.status_code == 200, r.text
        r = act(T, lid, "approve", note="TEST note approve")
        assert r.status_code == 200 and r.json()["listing"]["status"] == "live", r.text
        assert any(i["lot_id"] == lot for i in public_lots())
        assert requests.get(f"{API}/public/photos/{pid}").status_code == 200
        pub = requests.get(f"{API}/public/stock/{lot}")
        assert pub.status_code == 200 and "TEST secret collection note" not in pub.text and "99" not in pub.text.replace(lot, "")
        # admin status actions
        assert act(T, lid, "reserve", note="TEST internal reserve").json()["listing"]["status"] == "reserved"
        assert act(T, lid, "sold").json()["listing"]["status"] == "sold"
        assert act(T, lid, "relist").json()["listing"]["status"] == "live"
        assert act(T, lid, "take_down").status_code == 422
        assert act(T, lid, "take_down", reason="TEST take down reason", note="TEST internal").json()["listing"]["status"] == "taken_down"
        assert lot not in [i["lot_id"] for i in public_lots()]
        assert act(T, lid, "relist").json()["listing"]["status"] == "live"
        hist = requests.get(f"{API}/admin/listings/{lid}", headers=H(T["admin"])).json()["history"]
        assert any(h.get("internal_note") == "TEST internal reserve" for h in hist)
        # supplier history: no email / internal note
        sh = requests.get(f"{API}/supplier/listings/{lid}", headers=H(T["supplier"])).json()["history"]
        for h in sh:
            assert set(h.keys()) == {"id", "from_status", "to_status", "reason", "by", "at"}, h.keys()
        assert "test-admin" not in str(sh) and "TEST internal" not in str(sh)
        # supplier edit of live -> in_review & gone from public
        r = requests.put(f"{API}/supplier/listings/{lid}", headers=H(T["supplier"]), json={"capacity": "160 Ah"})
        assert r.status_code == 200 and r.json()["status"] == "in_review"
        assert requests.get(f"{API}/public/stock/{lot}").status_code == 404
        assert act(T, lid, "approve").status_code == 200
        r = requests.post(f"{API}/supplier/listings/{lid}/take-down", headers=H(T["supplier"]))
        assert r.status_code == 200 and r.json()["status"] == "taken_down"
        assert requests.get(f"{API}/public/stock/{lot}").status_code == 404

    def test_reject_resubmit(self, T):
        l = new_draft(T, title="TEST_ reject lot")
        upload(T, l["id"])
        assert requests.post(f"{API}/supplier/listings/{l['id']}/submit", headers=H(T["supplier"])).status_code == 200
        assert act(T, l["id"], "reject").status_code == 422
        r = act(T, l["id"], "reject", reason="TEST photos unclear")
        assert r.json()["listing"]["status"] == "rejected"
        s = requests.get(f"{API}/supplier/listings/{l['id']}", headers=H(T["supplier"])).json()
        assert s["listing"]["rejection_reason"] == "TEST photos unclear"
        assert requests.put(f"{API}/supplier/listings/{l['id']}", headers=H(T["supplier"]), json={"brand": "TEST_B2"}).status_code == 200
        r = requests.post(f"{API}/supplier/listings/{l['id']}/submit", headers=H(T["supplier"]))
        assert r.status_code == 200 and r.json()["status"] == "in_review"

    def test_delete_draft(self, T):
        l = new_draft(T, title="TEST_ delete me")
        assert requests.delete(f"{API}/supplier/listings/{l['id']}", headers=H(T["supplier"])).status_code == 200
        assert requests.get(f"{API}/supplier/listings/{l['id']}", headers=H(T["supplier"])).status_code == 404

    def test_supplier_cannot_see_sample_photo(self, T):
        items = [i for i in public_lots() if i["is_sample"] and i["photo_id"]]
        assert items
        assert requests.get(f"{API}/photos/{items[0]['photo_id']}", headers=H(T["supplier"])).status_code == 404


# ---- admin filters ----
class TestAdminFilters:
    def test_filters(self, T, sup_org):
        h = H(T["admin"])
        assert all(i["is_sample"] for i in requests.get(f"{API}/admin/listings?sample=true", headers=h).json()["items"])
        assert not any(i["is_sample"] for i in requests.get(f"{API}/admin/listings?sample=false", headers=h).json()["items"])
        assert all(i["battery_type"] == "lead_acid_inverter" for i in requests.get(f"{API}/admin/listings?battery_type=lead_acid_inverter", headers=h).json()["items"])
        assert all(i["status"] == "live" for i in requests.get(f"{API}/admin/listings?status=live", headers=h).json()["items"])
        assert requests.get(f"{API}/admin/listings?city=Noida", headers=h).json()["total"] >= 1
        assert requests.get(f"{API}/admin/listings?q=Exide", headers=h).json()["total"] >= 1
        assert requests.get(f"{API}/admin/listings?q=Test%20Supplier", headers=h).json()["total"] >= 1
        org_id = sup_org.get("id") or sup_org.get("organisation", {}).get("id")
        items = requests.get(f"{API}/admin/listings?org_id={org_id}", headers=h).json()["items"]
        assert items and all(i["org_id"] == org_id for i in items)

    def test_created_ids(self):
        print("CREATED", CREATED)
