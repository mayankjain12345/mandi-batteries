# R9 Phase 4: admin requests pipeline, matching/allocation, requirements board, internal notes, record activity, privacy.
# Uses ONLY test accounts and TEST_ lots created here. Never allocates sample lots. Takes down created live lots at the end.
import os
import re
import threading

import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"
CODE = os.environ.get("TEST_CODE", "")
IMG = "/app/backend/sample_images/lead_acid_ups.jpg"
S = {}  # shared state across ordered tests
CREATED_LOTS, CREATED_REQS, CREATED_NEEDS = [], [], []
SECRET = "TEST_SECRET_INTERNAL_NOTE_ZQX"


def _tok(email):
    r = requests.post(f"{API}/auth/verify-code", json={"email": email, "code": CODE})
    assert r.status_code == 200, r.text
    return r.json()["token"]


def _sess(email):
    s = requests.Session()
    s.headers["Authorization"] = f"Bearer {_tok(email)}"
    return s


@pytest.fixture(scope="module")
def T():
    return {"sup": _sess("test-supplier@r9test.in"), "buy": _sess("test-buyer@r9test.in"), "adm": _sess("test-admin@r9test.in")}


def make_lot(T, title, units, weight=None, wunit=None):
    sup, adm = T["sup"], T["adm"]
    r = sup.post(f"{API}/supplier/listings")
    assert r.status_code == 201, r.text
    l = r.json()
    CREATED_LOTS.append((l["id"], l["lot_id"]))
    body = {"battery_type": "lead_acid_ups", "brand": "TEST_Brand", "quantity_units": units, "condition": "used", "title": title,
            "pickup_same_as_registered": True, "voltage": "12 V"}
    if weight:
        body |= {"quantity_weight": weight, "weight_unit": wunit}
    assert sup.put(f"{API}/supplier/listings/{l['id']}", json=body).status_code == 200
    with open(IMG, "rb") as f:
        assert sup.post(f"{API}/supplier/listings/{l['id']}/photos", files={"file": ("a.jpg", f, "image/jpeg")}).status_code == 201
    assert sup.post(f"{API}/supplier/listings/{l['id']}/submit").status_code == 200
    r = adm.post(f"{API}/admin/listings/{l['id']}/status", json={"action": "approve"})
    assert r.status_code == 200, r.text
    assert r.json()["listing"]["status"] == "live"
    return l


def adm_lot(T, lid):
    return T["adm"].get(f"{API}/admin/listings/{lid}").json()["listing"]


def new_req(T, lot_id, **q):
    r = T["buy"].post(f"{API}/buyer/requests", json={"lot_id": lot_id, "timeline": "flexible", "notes": "TEST_ phase4", **q})
    assert r.status_code == 201, r.text
    CREATED_REQS.append((r.json()["id"], r.json()["request_id"]))
    return r.json()


def alloc(T, rid, items, move_to=None):
    return T["adm"].post(f"{API}/admin/requests/{rid}/allocations", json={"items": items, "move_to": move_to})


def move(T, rid, status, note=""):
    return T["adm"].post(f"{API}/admin/requests/{rid}/status", json={"status": status, "internal_note": note})


class TestPhase4:
    # ---- setup ----
    def test_00_setup_lots(self, T):
        S["A"] = make_lot(T, "TEST_ P4 lot A", 100, 2, "tons")
        S["B"] = make_lot(T, "TEST_ P4 lot B", 50, 1000, "kg")
        S["C"] = make_lot(T, "TEST_ P4 lot C", 30)
        S["D"] = make_lot(T, "TEST_ P4 lot D", 10, 500, "kg")
        S["req1"] = new_req(T, S["A"]["lot_id"], quantity_weight=2.5, weight_unit="tons")
        assert S["req1"]["status"] == "new"
        print("CREATED", [x[1] for x in CREATED_LOTS], S["req1"]["request_id"])

    # ---- matching ----
    def test_01_suggest(self, T):
        r = T["adm"].get(f"{API}/admin/requests/{S['req1']['id']}/suggest")
        assert r.status_code == 200, r.text
        s = r.json()
        assert s["basis"] == "kg" and s["requested"] == 2500
        c = s["candidates"]
        assert c[0]["lot_id"] == S["A"]["lot_id"] and c[0]["is_requested_lot"] is True
        kms = [x["km"] for x in c[1:]]
        assert kms == sorted(kms)
        assert all(x["battery_type"] == "lead_acid_ups" for x in c)
        total_avail = sum(x["available"] for x in c)
        assert abs(sum(x["suggested"] for x in c) - min(2500, total_avail)) < 1e-6
        assert s["suggested_total"] == min(2500, total_avail)
        assert S["C"]["lot_id"] in [x["lot_id"] for x in s["manual_check"]]
        assert S["C"]["lot_id"] not in [x["lot_id"] for x in c]
        assert abs(s["shortfall"] - max(0, 2500 - total_avail)) < 1e-6
        assert (s["shortfall_label"] == "") == (s["shortfall"] == 0)
        w = T["adm"].get(f"{API}/admin/requests/{S['req1']['id']}/suggest?widen=true").json()
        types = {x["battery_type"] for x in w["candidates"] + w["manual_check"]}
        print("widen types", types)
        assert len(types) >= 1

    # ---- over-allocation guards ----
    def test_02_over_allocation(self, T):
        rid, A, B = S["req1"]["id"], S["A"], S["B"]
        r = alloc(T, rid, [{"listing_id": A["id"], "quantity": 2001}])
        assert r.status_code == 409 and "2 tons free" in r.json()["detail"], r.text
        assert alloc(T, rid, [{"listing_id": A["id"], "quantity": 0}]).status_code == 422
        assert alloc(T, rid, [{"listing_id": A["id"], "quantity": -5}]).status_code == 422
        assert alloc(T, rid, [{"listing_id": A["id"], "quantity": 10}, {"listing_id": A["id"], "quantity": 10}]).status_code == 422
        # all or nothing
        r = alloc(T, rid, [{"listing_id": B["id"], "quantity": 100}, {"listing_id": A["id"], "quantity": 99999}])
        assert r.status_code == 409
        b = adm_lot(T, B["id"])
        assert b["status"] == "live" and not b.get("allocated_kg") and not b.get("allocated_units"), b
        assert T["adm"].get(f"{API}/admin/requests/{rid}").json()["request"]["covered"] == 0

    def test_03_confirm_allocation(self, T):
        rid, A, B = S["req1"]["id"], S["A"], S["B"]
        r = alloc(T, rid, [{"listing_id": A["id"], "quantity": 2000}, {"listing_id": B["id"], "quantity": 500}], "offer_sent")
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["request"]["status"] == "offer_sent" and d["request"]["covered"] == 2500
        assert len([a for a in d["allocations"] if a["status"] == "active"]) == 2
        S["allocB"] = next(a["id"] for a in d["allocations"] if a["lot_id"] == B["lot_id"])
        assert adm_lot(T, A["id"])["status"] == "reserved"
        assert adm_lot(T, B["id"])["status"] == "live"

    def test_04_public_buyer_supplier_quantities(self, T):
        A, B = S["A"], S["B"]
        pub = requests.get(f"{API}/public/stock?limit=200").json()["items"]
        ids = {x["lot_id"]: x for x in pub}
        assert A["lot_id"] not in ids
        assert B["lot_id"] in ids
        pb = requests.get(f"{API}/public/stock/{B['lot_id']}").json()
        print("public B", {k: v for k, v in pb.items() if "quant" in k or "remain" in k})
        assert "500" in str(pb) and "1000 kg" not in str(pb)
        bs = T["buy"].get(f"{API}/buyer/stock").json()["items"]
        assert A["lot_id"] not in [x["lot_id"] for x in bs]
        bl = T["buy"].get(f"{API}/buyer/stock/{B['lot_id']}").json()
        assert "1000 kg" not in str(bl) and "50 units" not in str(bl)
        sl = T["sup"].get(f"{API}/supplier/listings")
        raw = sl.text
        for bad in ("buyer", "request", "R9-REQ", "allocat", "internal_note"):
            assert bad.lower() not in raw.lower(), f"supplier JSON leaks '{bad}'"
        items = {x["lot_id"]: x for x in sl.json()["items"]}
        assert items[A["lot_id"]]["status"] == "reserved"
        assert items[B["lot_id"]]["status"] == "live"
        assert items[B["lot_id"]]["remaining_weight"] == 500 and items[B["lot_id"]]["remaining_units"] == 25
        dA = T["sup"].get(f"{API}/supplier/listings/{A['id']}")
        dB = T["sup"].get(f"{API}/supplier/listings/{B['id']}")
        for d in (dA, dB):
            for bad in ("buyer", "R9-REQ", "allocat", "internal_note"):
                assert bad.lower() not in d.text.lower(), f"supplier detail leaks '{bad}'"
        assert "Reserved through R9" in [h["reason"] for h in dA.json()["history"]]
        assert "Part of this lot reserved through R9" in [h["reason"] for h in dB.json()["history"]]

    def test_05_buyer_view_privacy(self, T):
        rid = S["req1"]["id"]
        d = T["buy"].get(f"{API}/buyer/requests/{rid}")
        assert d.status_code == 200
        j = d.json()
        assert j["request"]["status_label"] == "Offer sent"
        assert j["request"]["coverage_text"] == "Your request is covered."
        assert j["request"]["can_cancel"] is False
        for t in j["timeline"]:
            assert set(t.keys()) <= {"status", "label", "at"}, t
        raw = d.text + T["buy"].get(f"{API}/buyer/requests").text
        for bad in ("allocation", S["B"]["lot_id"], "km", "internal_note", "test-admin", "actor", "supplier"):
            assert bad not in raw, f"buyer leaks {bad}"
        # The list also holds the buyer's own older requests made directly on a "lot B", so check the title on this request only.
        assert "TEST_ P4 lot B" not in d.text, "buyer leaks the other allocated lot's title"
        c = T["buy"].post(f"{API}/buyer/requests/{rid}/cancel")
        assert c.status_code == 409 and "contact R9" in c.json()["detail"]

    def test_06_lock_guards(self, T):
        B = S["B"]
        r = T["sup"].put(f"{API}/supplier/listings/{B['id']}", json={"brand": "TEST_X"})
        assert r.status_code == 409 and "contact R9" in r.json()["detail"], r.text
        r = T["sup"].post(f"{API}/supplier/listings/{B['id']}/take-down")
        assert r.status_code == 409 and "contact R9" in r.json()["detail"], r.text
        r = T["adm"].post(f"{API}/admin/listings/{B['id']}/status", json={"action": "take_down", "reason": "TEST"})
        assert r.status_code == 409 and "release" in r.json()["detail"].lower(), r.text
        r = T["adm"].put(f"{API}/admin/listings/{B['id']}", json={"quantity_weight": 900})
        assert r.status_code == 409, r.text

    def test_07_release(self, T):
        rid, B = S["req1"]["id"], S["B"]
        r = T["adm"].delete(f"{API}/admin/requests/{rid}/allocations/{S['allocB']}")
        assert r.status_code == 200, r.text
        assert r.json()["request"]["covered"] == 2000
        assert any("Released" in (h.get("reason") or "") for h in r.json()["history"])
        b = T["buy"].get(f"{API}/buyer/stock/{B['lot_id']}").json()
        assert "1000 kg" in str(b) or "1 tons" in str(b) or "1 ton" in str(b), str(b)[:400]
        assert T["adm"].delete(f"{API}/admin/requests/{rid}/allocations/{S['allocB']}").status_code == 409
        j = T["buy"].get(f"{API}/buyer/requests/{rid}").json()
        assert j["request"]["coverage_text"] == "Partly covered: 2 tons of 2.5 tons.", j["request"]["coverage_text"]

    def test_08_stage_moves_and_close(self, T):
        rid, A, B = S["req1"]["id"], S["A"], S["B"]
        assert move(T, rid, "matching", SECRET).json()["request"]["status"] == "matching"
        assert move(T, rid, "matching").status_code == 409
        assert move(T, rid, "bogus").status_code == 422
        assert move(T, rid, "closed").status_code == 409
        assert alloc(T, rid, [{"listing_id": B["id"], "quantity": 500}]).status_code == 200
        r = move(T, rid, "confirmed", SECRET)
        assert r.status_code == 200 and r.json()["request"]["status"] == "confirmed"
        assert any(h.get("internal_note") == SECRET for h in r.json()["history"])
        for path in (f"/buyer/requests/{rid}", "/buyer/requests"):
            assert SECRET not in T["buy"].get(API + path).text
        assert T["buy"].get(f"{API}/buyer/requests/{rid}").json()["request"]["status_label"] == "Confirmed"
        T["adm"].put(f"{API}/admin/requests/{rid}/message", json={"buyer_message": "TEST_ message for buyer"})
        assert T["buy"].get(f"{API}/buyer/requests/{rid}").json()["request"]["buyer_message"] == "TEST_ message for buyer"
        r = move(T, rid, "closed")
        assert r.status_code == 200, r.text
        assert all(a["status"] == "sold" for a in r.json()["allocations"] if a["status"] != "released")
        a, b = adm_lot(T, A["id"]), adm_lot(T, B["id"])
        assert a["status"] == "sold"
        assert b["status"] == "live" and b["quantity_weight"] == 500 and b["quantity_units"] == 25 and not b.get("allocated_kg"), b
        hA = [h["reason"] for h in T["sup"].get(f"{API}/supplier/listings/{A['id']}").json()["history"]]
        hB = [h["reason"] for h in T["sup"].get(f"{API}/supplier/listings/{B['id']}").json()["history"]]
        assert "Sold through R9" in hA and "Part of this lot sold through R9" in hB, (hA, hB)
        assert move(T, rid, "matching").status_code == 409
        assert alloc(T, rid, [{"listing_id": B["id"], "quantity": 10}]).status_code == 409
        j = T["buy"].get(f"{API}/buyer/requests/{rid}").json()
        assert j["request"]["status_label"] == "Closed"
        c = T["buy"].post(f"{API}/buyer/requests/{rid}/cancel")
        assert c.status_code == 409

    def test_09_non_live_and_confirm_rule(self, T):
        r2 = new_req(T, S["B"]["lot_id"], quantity_units=5)
        S["req2"] = r2
        assert move(T, r2["id"], "confirmed").status_code == 409
        assert move(T, r2["id"], "closed").status_code == 409
        assert alloc(T, r2["id"], [{"listing_id": S["A"]["id"], "quantity": 1}]).status_code == 409  # A sold
        assert alloc(T, r2["id"], [{"listing_id": S["B"]["id"], "quantity": 5}]).status_code == 200
        before = adm_lot(T, S["B"]["id"])
        assert before["allocated_units"] == 5
        r = move(T, r2["id"], "cancelled", "TEST cancel")
        assert r.status_code == 200 and all(a["status"] == "released" for a in r.json()["allocations"])
        after = adm_lot(T, S["B"]["id"])
        assert not after.get("allocated_units") and after["status"] == "live"
        assert move(T, r2["id"], "new").status_code == 409
        assert T["buy"].get(f"{API}/buyer/requests/{r2['id']}").json()["request"]["status_label"] == "Cancelled"

    def test_10_concurrency(self, T):
        D = S["D"]
        ra = new_req(T, D["lot_id"], quantity_weight=500, weight_unit="kg")
        rb = new_req(T, D["lot_id"], quantity_weight=500, weight_unit="kg")
        res = []
        tok = T["adm"].headers["Authorization"]

        def go(rid):
            res.append(requests.post(f"{API}/admin/requests/{rid}/allocations", headers={"Authorization": tok},
                                     json={"items": [{"listing_id": D["id"], "quantity": 500}]}).status_code)
        th = [threading.Thread(target=go, args=(x["id"],)) for x in (ra, rb)]
        [t.start() for t in th]
        [t.join() for t in th]
        assert sorted(res) == [200, 409], res
        d = adm_lot(T, D["id"])
        assert d["allocated_kg"] == 500 and d["status"] == "reserved"
        for x in (ra, rb):
            assert move(T, x["id"], "cancelled").status_code == 200
        d = adm_lot(T, D["id"])
        assert not d.get("allocated_kg") and d["status"] == "live"

    def test_11_buyer_cancel_new(self, T):
        r = new_req(T, S["D"]["lot_id"], quantity_units=2)
        c = T["buy"].post(f"{API}/buyer/requests/{r['id']}/cancel")
        assert c.status_code == 200 and c.json()["request"]["status_label"] == "Cancelled"
        c2 = T["buy"].post(f"{API}/buyer/requests/{r['id']}/cancel")
        assert c2.status_code == 409 and c2.json()["detail"] == "This request is already cancelled."

    # ---- requirements ----
    def test_12_requirements(self, T):
        r = T["buy"].post(f"{API}/buyer/requirements", json={"battery_type": "lead_acid_ups", "quantity": 3, "unit": "tons", "frequency": "per_month",
                                                             "timeline": "flexible", "notes": "TEST_ P4 requirement"})
        assert r.status_code == 201, r.text
        nid = r.json()["id"]
        CREATED_NEEDS.append((nid, r.json()["requirement_id"]))
        S["need"] = r.json()
        lst = T["adm"].get(f"{API}/admin/requirements", params={"q": r.json()["requirement_id"]}).json()
        assert [x["id"] for x in lst["requirements"]] == [nid]
        assert all(x["status"] == "open" for x in T["adm"].get(f"{API}/admin/requirements?status=open").json()["requirements"])
        assert all(x["battery_type"] == "lead_acid_ups" for x in T["adm"].get(f"{API}/admin/requirements?battery_type=lead_acid_ups").json()["requirements"])
        d = T["adm"].get(f"{API}/admin/requirements/{nid}").json()
        kms = [c["km"] for c in d["candidates"]]
        assert kms == sorted(kms) and S["B"]["lot_id"] in [c["lot_id"] for c in d["candidates"]]
        assert all(c["supplier_name"] for c in d["candidates"])
        assert T["adm"].post(f"{API}/admin/requirements/{nid}/status", json={"status": "sourcing", "internal_note": SECRET}).status_code == 200
        b = T["buy"].get(f"{API}/buyer/requirements/{nid}")
        assert SECRET not in b.text
        print("buyer sourcing label", b.json()["requirement"]["status_label"])
        assert "sourcing" in b.json()["requirement"]["status_label"].lower()
        assert T["adm"].post(f"{API}/admin/requirements/{nid}/status", json={"status": "sourcing"}).status_code == 409
        assert T["adm"].post(f"{API}/admin/requirements/{nid}/status", json={"status": "x"}).status_code == 422
        assert T["adm"].post(f"{API}/admin/requirements/{nid}/status", json={"status": "fulfilled"}).status_code == 200
        assert T["buy"].get(f"{API}/buyer/requirements/{nid}").json()["requirement"]["status_label"] == "Fulfilled"
        assert T["buy"].post(f"{API}/buyer/requirements/{nid}/close").status_code == 409

    # ---- notes ----
    def test_13_notes(self, T):
        adm = T["adm"]
        org_sup = adm_lot(T, S["B"]["id"])["org_id"]
        org_buy = adm.get(f"{API}/admin/requests/{S['req1']['id']}").json()["request"]["buyer_org_id"]
        S["org_sup"], S["org_buy"] = org_sup, org_buy
        for et, eid in (("request", S["req1"]["id"]), ("requirement", S["need"]["id"]), ("listing", S["B"]["id"]),
                        ("organisation", org_sup), ("organisation", org_buy)):
            r = adm.post(f"{API}/admin/notes", json={"entity_type": et, "entity_id": eid, "text": SECRET})
            assert r.status_code == 201, (et, r.text)
            g = adm.get(f"{API}/admin/notes", params={"entity_type": et, "entity_id": eid})
            assert SECRET in g.text
        assert adm.post(f"{API}/admin/notes", json={"entity_type": "request", "entity_id": S["req1"]["id"], "text": "  "}).status_code == 422
        assert adm.post(f"{API}/admin/notes", json={"entity_type": "x", "entity_id": S["req1"]["id"], "text": "a"}).status_code == 422
        assert adm.post(f"{API}/admin/notes", json={"entity_type": "request", "entity_id": "6512bd43d9caa6e02c990b0a", "text": "a"}).status_code == 404
        for who in ("sup", "buy"):
            assert T[who].get(f"{API}/admin/notes", params={"entity_type": "request", "entity_id": S["req1"]["id"]}).status_code == 403
            assert T[who].post(f"{API}/admin/notes", json={"entity_type": "request", "entity_id": S["req1"]["id"], "text": "a"}).status_code == 403
        for s, path in ((T["sup"], "/supplier/listings"), (T["sup"], f"/supplier/listings/{S['B']['id']}"), (T["buy"], "/buyer/requests"),
                        (T["buy"], f"/buyer/requests/{S['req1']['id']}"), (T["buy"], f"/buyer/stock/{S['B']['lot_id']}"),
                        (requests, f"/public/stock/{S['B']['lot_id']}"), (T["buy"], f"/buyer/requirements/{S['need']['id']}")):
            assert SECRET not in s.get(API + path).text, path

    # ---- records ----
    def test_14_activity_and_listing_allocations(self, T):
        a = T["adm"].get(f"{API}/admin/organisations/{S['org_sup']}/activity").json()
        assert S["A"]["lot_id"] in [x["lot_id"] for x in a["allocations"]]
        b = T["adm"].get(f"{API}/admin/organisations/{S['org_buy']}/activity").json()
        assert S["req1"]["id"] in [x["id"] for x in b["requests"]] and S["need"]["id"] in [x["id"] for x in b["requirements"]]
        la = T["adm"].get(f"{API}/admin/listings/{S['B']['id']}/allocations").json()
        assert {x["status"] for x in la} >= {"sold", "released"}

    # ---- source + price on request ----
    def test_15_source_and_price(self, T):
        B = S["B"]
        src = T["buy"].get(f"{API}/buyer/stock/{B['lot_id']}").json()
        assert src["source"] in ("", "Scrap trade", "Collection network")
        assert src["price_on_request"] is True
        assert T["adm"].post(f"{API}/admin/listings/{B['id']}/source", json={"hidden": True}).status_code == 200
        assert T["buy"].get(f"{API}/buyer/stock/{B['lot_id']}").json()["source"] == ""

    # ---- guards ----
    def test_16_guards(self, T):
        rid, lid = S["req1"]["id"], S["B"]["id"]
        eps = [("get", "/admin/requests"), ("get", f"/admin/requests/{rid}"), ("post", f"/admin/requests/{rid}/status"),
               ("put", f"/admin/requests/{rid}/message"), ("get", f"/admin/requests/{rid}/suggest"), ("post", f"/admin/requests/{rid}/allocations"),
               ("get", "/admin/requirements"), ("get", "/admin/notes?entity_type=request&entity_id=" + rid), ("post", f"/admin/listings/{lid}/source"),
               ("get", f"/admin/listings/{lid}/allocations"), ("get", f"/admin/organisations/{S['org_sup']}/activity"),
               ("delete", f"/admin/requests/{rid}/allocations/6512bd43d9caa6e02c990b0a"), ("get", f"/admin/requirements/{S['need']['id']}")]
        bad = []
        for m, p in eps:
            if getattr(requests, m)(API + p, json={}).status_code != 401:
                bad.append(("unauth", p))
            for who in ("sup", "buy"):
                if getattr(T[who], m)(API + p, json={}).status_code != 403:
                    bad.append((who, p))
        assert not bad, bad

    def test_17_dashboard(self, T):
        d = T["adm"].get(f"{API}/admin/dashboard").json()
        c = T["adm"].get(f"{API}/admin/requests").json()["counts"]
        assert all(d["requests_by_stage"].get(k) == c[k] for k in ("new", "matching", "offer_sent", "confirmed"))
        assert d["open_requests"] == sum(c[k] for k in ("new", "matching", "offer_sent", "confirmed"))
        rc = T["adm"].get(f"{API}/admin/requirements").json()["counts"]
        assert d["open_requirements"] == rc["open"] + rc["sourcing"]

    def test_18_search(self, T):
        j = T["adm"].get(f"{API}/admin/requests", params={"q": S["req1"]["request_id"]}).json()
        assert [x["id"] for x in j["requests"]] == [S["req1"]["id"]]
        j = T["adm"].get(f"{API}/admin/requests", params={"q": S["D"]["lot_id"]}).json()
        assert len(j["requests"]) >= 3

    def test_99_cleanup(self, T):
        # take down live TEST lots created here (B, C, D); A is sold. Cancel any open request we created.
        for rid, code in CREATED_REQS:
            st = T["adm"].get(f"{API}/admin/requests/{rid}").json()["request"]["status"]
            if st not in ("closed", "cancelled"):
                move(T, rid, "cancelled", "TEST cleanup")
        out = []
        for lid, lot in CREATED_LOTS:
            l = adm_lot(T, lid)
            if l["status"] in ("live", "reserved", "in_review"):
                r = T["adm"].post(f"{API}/admin/listings/{lid}/status", json={"action": "take_down", "reason": "TEST cleanup phase 4"})
                out.append((lot, r.status_code))
            else:
                out.append((lot, l["status"]))
        print("CLEANUP", out, "REQS", [c for _, c in CREATED_REQS], "NEEDS", [c for _, c in CREATED_NEEDS])
        assert all(x[1] in (200, "sold", "taken_down") for x in out), out
