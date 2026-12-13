# R9 Phase 1 regression: auth, role guards, privacy, validation, admin read APIs
import os
import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
API = f"{BASE_URL}/api"
CODE = os.environ.get("TEST_CODE", "")
FORBIDDEN_KEYS = {"lat", "lng", "user_id", "geo_precision", "notes", "history", "internal_notes"}

VALID = {
    "name": "TEST_Validation Org", "org_type": "scrap_dealer", "contact_person": "Ramesh Kumar",
    "mobile": "9876543210", "address": "12 Industrial Area", "city": "New Delhi", "state": "Delhi",
    "pincode": "110001", "gstin": "07ABCDE1234F1Z5", "pan": "ABCDE1234F", "materials": ["lead_acid_automotive"],
}


def _login(email):
    r = requests.post(f"{API}/auth/verify-code", json={"email": email, "code": CODE})
    if r.status_code != 200:
        pytest.skip(f"login failed for {email}: {r.text}")
    return {"Authorization": f"Bearer {r.json()['token']}"}


@pytest.fixture(scope="module")
def sup():
    return _login("test-supplier@r9test.in")


@pytest.fixture(scope="module")
def buy():
    return _login("test-buyer@r9test.in")


@pytest.fixture(scope="module")
def adm():
    return _login("test-admin@r9test.in")


# --- health / openapi
def test_openapi_reachable():
    r = requests.get(f"{API}/openapi.json")
    assert r.status_code == 200 and "paths" in r.json()


# --- auth
class TestAuth:
    def test_wrong_code_test_email(self):
        r = requests.post(f"{API}/auth/verify-code", json={"email": "test-supplier@r9test.in", "code": "111111"})
        assert r.status_code == 400 and "Wrong code" in r.json()["detail"]

    def test_non_allowlisted_cannot_use_fixed_code(self):
        r = requests.post(f"{API}/auth/verify-code", json={"email": "delivered@resend.dev", "code": CODE})
        assert r.status_code == 400

    def test_bad_code_format(self):
        r = requests.post(f"{API}/auth/verify-code", json={"email": "test-supplier@r9test.in", "code": "12ab"})
        assert r.status_code == 400

    def test_me_roles(self, sup, buy, adm):
        assert requests.get(f"{API}/auth/me", headers=sup).json()["role"] == "supplier"
        assert requests.get(f"{API}/auth/me", headers=buy).json()["role"] == "buyer"
        me = requests.get(f"{API}/auth/me", headers=adm).json()
        assert me["role"] == "admin" and me["has_organisation"] is False

    def test_me_unauth(self):
        assert requests.get(f"{API}/auth/me").status_code == 401
        assert requests.get(f"{API}/auth/me", headers={"Authorization": "Bearer junk"}).status_code == 401

    def test_role_change_blocked(self, sup, buy, adm):
        assert requests.post(f"{API}/auth/role", json={"role": "buyer"}, headers=sup).status_code == 409
        assert requests.post(f"{API}/auth/role", json={"role": "supplier"}, headers=buy).status_code == 409
        assert requests.post(f"{API}/auth/role", json={"role": "supplier"}, headers=adm).status_code == 403
        assert requests.post(f"{API}/auth/role", json={"role": "admin"}, headers=sup).status_code == 422

    def test_logout_invalidates_token(self):
        h = _login("test-supplier@r9test.in")
        assert requests.post(f"{API}/auth/logout", headers=h).status_code == 200
        assert requests.get(f"{API}/auth/me", headers=h).status_code == 401


# --- role guards
ADMIN_GETS = ["/admin/dashboard", "/admin/organisations", "/admin/organisations/000000000000000000000000"]


class TestGuards:
    @pytest.mark.parametrize("path", ADMIN_GETS)
    def test_admin_401_403(self, path, sup, buy):
        assert requests.get(f"{API}{path}").status_code == 401
        assert requests.get(f"{API}{path}", headers=sup).status_code == 403
        assert requests.get(f"{API}{path}", headers=buy).status_code == 403

    def test_admin_post_guards(self, sup, buy):
        oid = "000000000000000000000000"
        for p, body in [("verify", None), ("reject", {"reason": "xyz"}), ("notes", {"text": "x"})]:
            assert requests.post(f"{API}/admin/organisations/{oid}/{p}", json=body).status_code == 401
            assert requests.post(f"{API}/admin/organisations/{oid}/{p}", json=body, headers=sup).status_code == 403
            assert requests.post(f"{API}/admin/organisations/{oid}/{p}", json=body, headers=buy).status_code == 403

    def test_supplier_area_guard(self, buy, adm):
        assert requests.get(f"{API}/supplier/organisation").status_code == 401
        assert requests.get(f"{API}/supplier/organisation", headers=buy).status_code == 403
        assert requests.get(f"{API}/supplier/organisation", headers=adm).status_code == 403
        assert requests.put(f"{API}/supplier/organisation", json=VALID, headers=buy).status_code == 403

    def test_buyer_area_guard(self, sup, adm):
        assert requests.get(f"{API}/buyer/organisation").status_code == 401
        assert requests.get(f"{API}/buyer/organisation", headers=sup).status_code == 403
        assert requests.get(f"{API}/buyer/organisation", headers=adm).status_code == 403


# --- privacy
class TestPrivacy:
    @pytest.mark.parametrize("kind", ["supplier", "buyer"])
    def test_own_org_no_private_keys(self, kind, sup, buy):
        h = sup if kind == "supplier" else buy
        r = requests.get(f"{API}/{kind}/organisation", headers=h)
        assert r.status_code == 200
        d = r.json()
        assert not (FORBIDDEN_KEYS & set(d.keys())), d.keys()
        assert d["kind"] == kind and d["status"] in ("pending", "verified", "rejected")

    def test_buyer_volume_stored(self, buy):
        d = requests.get(f"{API}/buyer/organisation", headers=buy).json()
        assert d["monthly_volume"] and d["monthly_volume"]["unit"] in ("tons", "units")

    def test_register_again_conflict(self, sup):
        r = requests.post(f"{API}/supplier/organisation", json=VALID, headers=sup)
        assert r.status_code == 409


# --- validation (server side, nothing is saved because validation fails)
class TestValidation:
    @pytest.mark.parametrize("field,value", [
        ("gstin", "07ABCDE1234"), ("pan", "ABCD1234"), ("mobile", "12345"), ("mobile", "5876543210"),
        ("pincode", "999999"), ("pincode", "12345"), ("materials", []), ("org_type", "factory"), ("state", "Narnia"),
    ])
    def test_supplier_put_rejects(self, field, value, sup):
        body = {**VALID, field: value}
        r = requests.put(f"{API}/supplier/organisation", json=body, headers=sup)
        assert r.status_code == 422
        assert field in r.json()["detail"]["fields"]

    def test_buyer_volume_required(self, buy):
        body = {**VALID, "org_type": "factory", "monthly_volume_value": None, "monthly_volume_unit": "kg"}
        r = requests.put(f"{API}/buyer/organisation", json=body, headers=buy)
        assert r.status_code == 422
        f = r.json()["detail"]["fields"]
        assert "monthly_volume_value" in f and "monthly_volume_unit" in f

    def test_pincode_meta(self, sup):
        assert requests.get(f"{API}/meta/pincode/110001", headers=sup).json()["valid"] is True
        assert requests.get(f"{API}/meta/pincode/999999", headers=sup).json()["valid"] is False
        assert requests.get(f"{API}/meta/pincode/110001").status_code == 401

    def test_options(self):
        r = requests.get(f"{API}/meta/options")
        assert r.status_code == 200
        d = r.json()
        assert len(d["states"]) >= 28 and d["supplier_types"] and d["buyer_types"] and d["battery_types"]


# --- admin read APIs
class TestAdmin:
    def test_dashboard(self, adm):
        d = requests.get(f"{API}/admin/dashboard", headers=adm).json()
        assert d["suppliers"]["total"] >= 1 and d["buyers"]["total"] >= 1
        assert isinstance(d["recent_signups"], list) and "pending_suppliers" in d

    def test_list_filters(self, adm):
        r = requests.get(f"{API}/admin/organisations", params={"kind": "buyer", "q": "test-buyer"}, headers=adm).json()
        assert r["total"] == 1 and r["items"][0]["email"] == "test-buyer@r9test.in"
        assert "lat" in r["items"][0]
        r = requests.get(f"{API}/admin/organisations", params={"kind": "supplier", "city": "zzzznocity"}, headers=adm).json()
        assert r["total"] == 0
        r = requests.get(f"{API}/admin/organisations", params={"q": "07ABCDE1234F1Z5"}, headers=adm).json()
        assert r["total"] >= 1
        assert requests.get(f"{API}/admin/organisations", params={"status": "bogus"}, headers=adm).status_code == 422

    def test_mismatch_flag_visible_to_admin(self, adm):
        r = requests.get(f"{API}/admin/organisations", params={"kind": "buyer", "q": "test-buyer"}, headers=adm).json()
        org = r["items"][0]
        d = requests.get(f"{API}/admin/organisations/{org['id']}", headers=adm).json()
        assert "history" in d and "notes" in d
        assert d["organisation"]["checks"]["gstin_format_ok"] is True

    def test_detail_bad_id(self, adm):
        assert requests.get(f"{API}/admin/organisations/notanid", headers=adm).status_code == 404
        assert requests.get(f"{API}/admin/organisations/000000000000000000000000", headers=adm).status_code == 404

    def test_reject_requires_reason_and_note_empty(self, adm):
        org = requests.get(f"{API}/admin/organisations", params={"kind": "buyer"}, headers=adm).json()["items"][0]
        r = requests.post(f"{API}/admin/organisations/{org['id']}/reject", json={"reason": "  "}, headers=adm)
        assert r.status_code == 422
        r = requests.post(f"{API}/admin/organisations/{org['id']}/notes", json={"text": "  "}, headers=adm)
        assert r.status_code == 422
