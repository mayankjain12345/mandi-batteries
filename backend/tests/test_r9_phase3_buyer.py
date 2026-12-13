# Phase 3 (buyer side) regression: privacy, bands, anti-triangulation, filters, requests, requirements, pending flow, isolation, admin.
import os
import json
import datetime as dt
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"
CODE = os.environ.get("TEST_CODE", "")
CARD_KEYS = {"lot_id", "title", "battery_type", "brand", "quantity_units", "quantity_weight", "weight_unit", "condition", "photo_id", "is_sample"}
BUYER_CARD_KEYS = CARD_KEYS | {"distance_band"}
LOT_KEYS = BUYER_CARD_KEYS | {"voltage", "capacity", "specifications", "recoverable_materials", "suitable_recycler", "safety_notes", "photo_ids",
                              "status", "indicative_price", "price_on_request", "source", "history", "can_request"}
FORBIDDEN = ["org_id", "supplier", "pickup", "private", "pincode", "city", '"lat"', '"lng"', "km", "expected_price", "email", "mobile",
             "actor", "internal_note", "R9 Sample Supplier"]
RANK = ["within_25", "within_50", "within_100", "within_200", "within_500", "over_500"]
CREATED = []  # ids of records this run created (left in place by request)


def _token(email):
    r = requests.post(f"{API}/auth/verify-code", json={"email": email, "code": CODE})
    assert r.status_code == 200, r.text
    return r.json()["token"]


def _s(email):
    s = requests.Session()
    s.headers["Authorization"] = f"Bearer {_token(email)}"
    return s


@pytest.fixture(scope="module")
def buyer():
    return _s("test-buyer@r9test.in")


@pytest.fixture(scope="module")
def supplier():
    return _s("test-supplier@r9test.in")


@pytest.fixture(scope="module")
def admin():
    return _s("test-admin@r9test.in")


@pytest.fixture(scope="module")
def stock(buyer):
    r = buyer.get(f"{API}/buyer/stock")
    assert r.status_code == 200
    return r.json()


def _scan(text):
    import re
    # word-boundary match so 'capacity'/'factory'/'mobile phone' titles are not false positives for city/actor/mobile
    hits = [w for w in FORBIDDEN if re.search(r"(?<![a-z_])" + re.escape(w.strip('"').lower()) + r"(?![a-z_])", text.lower())]
    return [h for h in hits if not (h == "mobile" and re.search(r"mobile phone", text.lower()) and '"mobile"' not in text)]


# ---- privacy ----
def test_stock_keys_and_forbidden_words(stock):
    assert stock["verified"] is True
    assert len(stock["items"]) >= 15
    for it in stock["items"]:
        assert set(it.keys()) == BUYER_CARD_KEYS, it.keys()
    assert _scan(json.dumps(stock)) == []


def test_lot_detail_keys_and_forbidden_words(buyer, stock):
    for it in stock["items"][:20]:
        r = buyer.get(f"{API}/buyer/stock/{it['lot_id']}")
        assert r.status_code == 200
        d = r.json()
        assert set(d.keys()) == LOT_KEYS, set(d.keys()) ^ LOT_KEYS
        assert _scan(r.text) == [], (it["lot_id"], _scan(r.text))
        for h in d["history"]:
            assert set(h.keys()) == {"label", "at"}
        assert d["source"] in ("Scrap trade", "Collection network", "")
        assert d["distance_band"] == it["distance_band"]
        if d["indicative_price"] is None:
            assert d["price_on_request"] is True


# ---- bands ----
def test_band_ordering(stock):
    ranks = [RANK.index(i["distance_band"]) for i in stock["items"]]
    assert ranks == sorted(ranks)
    assert stock["items"][0]["distance_band"] == "within_25"


@pytest.mark.parametrize("band", ["within_50", "over_500", "within_25"])
def test_band_filter(buyer, band):
    r = buyer.get(f"{API}/buyer/stock", params={"band": band})
    assert r.status_code == 200
    for i in r.json()["items"]:
        if band == "over_500":
            assert i["distance_band"] == "over_500"
        else:
            assert RANK.index(i["distance_band"]) <= RANK.index(band)


def test_unknown_band_422(buyer):
    assert buyer.get(f"{API}/buyer/stock", params={"band": "within_1"}).status_code == 422


# ---- anti triangulation ----
def test_query_params_ignored(buyer, stock):
    r = buyer.get(f"{API}/buyer/stock", params={"pincode": "400001", "lat": 19, "lng": 72, "delivery_pincode": "400001"})
    assert r.status_code == 200
    a = {i["lot_id"]: i["distance_band"] for i in stock["items"]}
    b = {i["lot_id"]: i["distance_band"] for i in r.json()["items"]}
    assert a == b
    lot = stock["items"][0]
    d = buyer.get(f"{API}/buyer/stock/{lot['lot_id']}", params={"pincode": "400001", "lat": 19, "lng": 72}).json()
    assert d["distance_band"] == lot["distance_band"]


def test_openapi_no_location_params():
    d = requests.get(f"{API}/openapi.json").json()
    for p, v in d["paths"].items():
        if not p.startswith(("/api/buyer", "/api/public", "/api/meta")):
            continue
        for m, o in v.items():
            names = {x["name"] for x in o.get("parameters", [])}
            if p == "/api/meta/pincode/{pincode}":
                continue
            assert not names & {"pincode", "lat", "lng", "lon", "delivery_pincode"}, (p, names)


def test_meta_pincode_only_valid(buyer):
    r = buyer.get(f"{API}/meta/pincode/400001")
    assert r.json() == {"valid": True}
    assert buyer.get(f"{API}/meta/pincode/999999").json() == {"valid": False}


# ---- filters ----
def test_filters(buyer, stock):
    g = lambda **p: buyer.get(f"{API}/buyer/stock", params=p).json()["items"]
    la = g(category="lead_acid")
    li = g(category="li_ion")
    assert la and li and not {i["lot_id"] for i in la} & {i["lot_id"] for i in li}
    ex = g(brand="exide")
    assert ex and all("exide" in i["brand"].lower() for i in ex)
    assert {i["lot_id"] for i in g(brand="EXI")} == {i["lot_id"] for i in ex}
    # tons vs kg
    t = {i["lot_id"] for i in g(min_quantity=2, quantity_unit="tons")}
    k = {i["lot_id"] for i in g(min_quantity=2000, quantity_unit="kg")}
    assert t == k
    for i in stock["items"]:
        kg = (i["quantity_weight"] or 0) * (1000 if i["weight_unit"] == "tons" else 1)
        assert (i["lot_id"] in k) == (kg >= 2000)
    u = g(min_quantity=100, quantity_unit="units")
    assert all((i["quantity_units"] or 0) >= 100 for i in u)
    bt = stock["items"][0]["battery_type"]
    assert all(i["battery_type"] == bt for i in g(battery_type=bt))
    cond = stock["items"][0]["condition"]
    assert all(i["condition"] == cond for i in g(condition=cond))
    word = stock["items"][0]["title"].split()[0]
    assert all(word.lower() in i["title"].lower() for i in g(q=word))
    comb = g(category="lead_acid", brand="exide", band="within_50")
    assert all("exide" in i["brand"].lower() and RANK.index(i["distance_band"]) <= 1 for i in comb)
    assert g(q="zzzz_nothing_matches") == []


# ---- requests ----
@pytest.fixture(scope="module")
def new_request(buyer, stock):
    lot = stock["items"][0]["lot_id"]
    r = buyer.post(f"{API}/buyer/requests", json={"lot_id": lot, "quantity_weight": 5, "weight_unit": "tons", "timeline": "within_2_weeks",
                                                   "notes": "TEST_ api request", "delivery_same_as_registered": True})
    assert r.status_code == 201, r.text
    CREATED.append(("request", r.json()["request_id"]))
    return r.json()


def test_request_created(new_request):
    assert new_request["request_id"].startswith("R9-REQ-") and len(new_request["request_id"]) == 13
    assert new_request["status"] == "new" and new_request["can_cancel"] is True
    # buyer's own delivery block may carry city/pincode; nothing about the supplier
    assert not {"org_id", "supplier", "pickup", "expected_price", "km"} & set(_scan(json.dumps(new_request)))


def test_request_validation(buyer, stock):
    lot = stock["items"][0]["lot_id"]
    r = buyer.post(f"{API}/buyer/requests", json={"lot_id": lot})
    assert r.status_code == 422 and "quantity" in r.json()["detail"]["fields"] and "timeline" in r.json()["detail"]["fields"]
    r = buyer.post(f"{API}/buyer/requests", json={"lot_id": lot, "quantity_units": 3, "timeline": "flexible", "delivery_same_as_registered": False,
                                                   "delivery_address": "TEST_ 1 Marine Drive", "delivery_city": "Mumbai",
                                                   "delivery_state": "Maharashtra", "delivery_pincode": "999999"})
    assert r.status_code == 422 and "delivery_pincode" in r.json()["detail"]["fields"]
    past = (dt.date.today() - dt.timedelta(days=3)).isoformat()
    r = buyer.post(f"{API}/buyer/requests", json={"lot_id": lot, "quantity_units": 3, "timeline": "by_date", "needed_by": past})
    assert r.status_code == 422 and "needed_by" in r.json()["detail"]["fields"]
    r = buyer.post(f"{API}/buyer/requests", json={"lot_id": "R9-BAT-999999", "quantity_units": 3, "timeline": "flexible"})
    assert r.status_code == 404


def test_request_other_delivery_no_band_change(buyer, stock):
    lot = stock["items"][0]
    r = buyer.post(f"{API}/buyer/requests", json={"lot_id": lot["lot_id"], "quantity_units": 3, "timeline": "flexible", "delivery_same_as_registered": False,
                                                   "delivery_address": "TEST_ 1 Marine Drive", "delivery_city": "Mumbai",
                                                   "delivery_state": "Maharashtra", "delivery_pincode": "400001", "notes": "TEST_ mumbai"})
    assert r.status_code == 201, r.text
    CREATED.append(("request", r.json()["request_id"]))
    assert "km" not in r.text and "distance" not in r.text and '"lat"' not in r.text
    again = {i["lot_id"]: i["distance_band"] for i in buyer.get(f"{API}/buyer/stock").json()["items"]}
    assert again == {i["lot_id"]: i["distance_band"] for i in stock["items"]}
    assert buyer.get(f"{API}/buyer/stock/{lot['lot_id']}").json()["distance_band"] == lot["distance_band"]
    # leave no open test request in the admin pipeline
    assert buyer.post(f"{API}/buyer/requests/{r.json()['id']}/cancel").status_code == 200


def _open_requests(admin):
    # Phase 4: /admin/requests returns per-stage counts; open = every stage that is not closed or cancelled.
    counts = admin.get(f"{API}/admin/requests").json()["counts"]
    return sum(counts[s] for s in ("new", "matching", "offer_sent", "confirmed"))


def test_request_list_detail_cancel(buyer, new_request, admin):
    mine = buyer.get(f"{API}/buyer/requests").json()
    assert any(r["request_id"] == new_request["request_id"] for r in mine["requests"])
    d = buyer.get(f"{API}/buyer/requests/{new_request['id']}").json()
    assert d["timeline"][0]["label"] == "Received"  # Phase 4 buyer wording
    assert "actor" not in json.dumps(d)
    before = _open_requests(admin)
    c = buyer.post(f"{API}/buyer/requests/{new_request['id']}/cancel")
    # Phase 4: Cancelled is its own stage (was closed + closed_reason in Phase 3).
    assert c.status_code == 200 and c.json()["request"]["status"] == "cancelled" and c.json()["request"]["status_label"] == "Cancelled"
    assert c.json()["timeline"][-1]["label"] == "Cancelled by you"
    again = buyer.post(f"{API}/buyer/requests/{new_request['id']}/cancel")
    assert again.status_code == 409 and again.json()["detail"] == "This request is already cancelled."
    after = _open_requests(admin)
    assert after == before - 1
    dash = admin.get(f"{API}/admin/dashboard").json()
    assert dash["open_requests"] == after


def test_random_request_404(buyer):
    assert buyer.get(f"{API}/buyer/requests/6512bd43d9caa6e02c990b0a").status_code == 404
    assert buyer.get(f"{API}/buyer/requirements/6512bd43d9caa6e02c990b0a").status_code == 404
    assert buyer.get(f"{API}/buyer/requests/notanid").status_code in (404, 422)


# ---- requirements ----
def test_requirement_flow(buyer, admin):
    r = buyer.post(f"{API}/buyer/requirements", json={})
    assert r.status_code == 422
    f = r.json()["detail"]["fields"]
    assert {"battery_type", "quantity", "unit", "frequency", "timeline"} <= set(f)
    bt = buyer.get(f"{API}/meta/options").json()
    types = bt.get("battery_types") or []
    btid = types[0]["id"] if types else "car_battery"
    r = buyer.post(f"{API}/buyer/requirements", json={"battery_type": btid, "quantity": 2, "unit": "tons", "frequency": "per_month",
                                                       "timeline": "flexible", "notes": "TEST_ requirement"})
    assert r.status_code == 201, r.text
    rid = r.json()["id"]
    CREATED.append(("requirement", r.json()["requirement_id"]))
    assert r.json()["requirement_id"].startswith("R9-NEED-")
    ad = admin.get(f"{API}/admin/requirements/{rid}")
    assert ad.status_code == 200 and ad.json()["buyer"]["email"]
    assert buyer.post(f"{API}/buyer/requirements/{rid}/close").status_code == 200
    assert buyer.post(f"{API}/buyer/requirements/{rid}/close").status_code == 409


# ---- supplier isolation ----
def test_supplier_isolation(supplier):
    for m, p in [("get", "/buyer/stock"), ("get", "/buyer/stock/R9-BAT-000002"), ("get", "/buyer/requests"), ("post", "/buyer/requests"),
                 ("post", "/buyer/requirements"), ("get", "/admin/requests"), ("get", "/admin/requests/6512bd43d9caa6e02c990b0a"),
                 ("get", "/admin/requirements/6512bd43d9caa6e02c990b0a")]:
        r = getattr(supplier, m)(f"{API}{p}", json={})
        assert r.status_code == 403, (p, r.status_code)
    ls = supplier.get(f"{API}/supplier/listings")
    assert ls.status_code == 200
    txt = ls.text.lower()
    assert "request" not in txt and "buyer" not in txt and "requirement" not in txt
    items = ls.json() if isinstance(ls.json(), list) else ls.json().get("items", ls.json().get("listings", []))
    if items:
        d = supplier.get(f"{API}/supplier/listings/{items[0]['id']}")
        assert d.status_code == 200
        assert "buyer" not in d.text.lower() and "requirement" not in d.text.lower()


def test_unauth_401():
    for p in ["/buyer/stock", "/buyer/requests", "/admin/requests"]:
        assert requests.get(f"{API}{p}").status_code == 401


# ---- admin ----
def test_admin_request_detail(admin, buyer):
    d = admin.get(f"{API}/admin/requests").json()
    assert d["requests"]
    r = d["requests"][0]
    assert r["buyer"]["name"]
    det = admin.get(f"{API}/admin/requests/{r['id']}").json()
    assert det["buyer"]["email"] and det["buyer"]["mobile"] and det["listing"]["lot_id"] == r["lot_id"] and det["history"]


# ---- public ----
def test_public_stock():
    body = requests.get(f"{API}/public/stock", params={"limit": 200}).json()
    assert set(body.keys()) == {"items"}  # no lot count is exposed publicly
    assert len(body["items"]) >= 15
    for i in body["items"]:
        assert set(i.keys()) == CARD_KEYS


# ---- pending buyer (restored at the end) ----
def test_pending_flow_and_restore(buyer, admin, stock):
    org = buyer.get(f"{API}/buyer/organisation").json()
    org = org.get("organisation", org)
    assert org["status"] == "verified" and org["pincode"] == "110020"
    keys = ["name", "org_type", "contact_person", "mobile", "address", "city", "state", "pincode", "gstin", "pan", "materials",
            "monthly_volume_value", "monthly_volume_unit"]
    body = {k: org.get(k) for k in keys}
    body = {k: v for k, v in body.items() if v is not None}
    body["monthly_volume_value"] = (org.get("monthly_volume") or {}).get("value")
    body["monthly_volume_unit"] = (org.get("monthly_volume") or {}).get("unit")
    try:
        r = buyer.put(f"{API}/buyer/organisation", json={**body, "pincode": "110001"})
        assert r.status_code == 200, r.text
        assert r.json().get("status", r.json().get("organisation", {}).get("status")) == "pending"
        s = buyer.get(f"{API}/buyer/stock").json()
        assert s["verified"] is False and all(i["distance_band"] is None for i in s["items"])
        assert buyer.get(f"{API}/buyer/stock", params={"band": "within_50"}).status_code == 403
        d = buyer.get(f"{API}/buyer/stock/{stock['items'][0]['lot_id']}").json()
        assert d["indicative_price"] is None and d["distance_band"] is None and d["can_request"] is False and d["price_on_request"] is False
        r1 = buyer.post(f"{API}/buyer/requests", json={"lot_id": stock["items"][0]["lot_id"], "quantity_units": 1, "timeline": "flexible"})
        r2 = buyer.post(f"{API}/buyer/requirements", json={})
        assert r1.status_code == 403 and r2.status_code == 403 and "verif" in r1.json()["detail"].lower()
        assert buyer.get(f"{API}/buyer/requests").status_code == 200
    finally:
        buyer.put(f"{API}/buyer/organisation", json={**body, "pincode": "110020"})
        v = admin.post(f"{API}/admin/organisations/{org['id']}/verify", json={})
        org2 = buyer.get(f"{API}/buyer/organisation").json()
        org2 = org2.get("organisation", org2)
        print("restore:", v.status_code, org2["status"], org2["pincode"], "CREATED:", CREATED)
        assert org2["status"] == "verified" and org2["pincode"] == "110020"
