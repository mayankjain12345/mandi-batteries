import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Loader2, Search, X } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage, useOptions } from "@/lib/api";
import { ListingRow } from "@/components/ListingBits";

export default function AdminListings() {
  const options = useOptions();
  const [params, setParams] = useSearchParams();
  const view = params.get("view") === "all" ? "all" : "review";
  const orgId = params.get("org_id") || "";
  const [filters, setFilters] = useState({ q: "", status: "", battery_type: "", city: "", sample: "" });
  const [sample, setSample] = useState(null);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [reload, setReload] = useState(0);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const set = (k, v) => setFilters((f) => ({ ...f, [k]: v }));

  useEffect(() => {
    setData(null);
    const t = setTimeout(() => {
      const query = view === "review" ? { status: "in_review", oldest_first: true, limit: 200 } : { ...filters, org_id: orgId, limit: 200 };
      const clean = Object.fromEntries(Object.entries(query).filter(([, v]) => v !== ""));
      api.get("/admin/listings", { params: clean }).then((r) => { setData(r.data); setError(""); }).catch((e) => setError(errorMessage(e)));
    }, 300);
    return () => clearTimeout(t);
  }, [view, filters, orgId, reload]);

  useEffect(() => {
    api.get("/admin/sample-data").then((r) => setSample(r.data)).catch(() => {});
  }, [reload]);

  const sampleAction = async (action) => {
    try {
      await api.post(`/admin/sample-data/${action}`);
      toast.success(action === "remove" ? "Sample stock removed." : "Sample stock added.");
    } catch (e) {
      toast.error(errorMessage(e));
    }
    setConfirmRemove(false);
    setReload((n) => n + 1);
  };

  const supplierName = orgId && data?.items[0]?.supplier?.name;

  return (
    <div data-testid="admin-listings-page">
      <h1 className="text-3xl font-extrabold tracking-tight text-[#132A1C] sm:text-4xl">Listings</h1>
      <div className="mt-6 flex gap-2" role="tablist">
        {[["review", "Waiting for review"], ["all", "All listings"]].map(([id, label]) => (
          <button key={id} role="tab" aria-selected={view === id} onClick={() => setParams(id === "all" ? { view: "all" } : {})} data-testid={`admin-listings-tab-${id}`}
            className={`min-h-[44px] rounded-lg px-4 text-sm font-semibold transition-colors ${view === id ? "bg-emerald-700 text-white" : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}>{label}</button>
        ))}
      </div>
      {view === "all" && (
        <>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
              <input className="r9-input pl-10" placeholder="Lot ID, title, brand, supplier" value={filters.q} onChange={(e) => set("q", e.target.value)} data-testid="admin-listings-search-input" aria-label="Search" />
            </div>
            <select className="r9-input" value={filters.status} onChange={(e) => set("status", e.target.value)} data-testid="admin-listings-status-select" aria-label="Status">
              <option value="">All statuses (not drafts)</option>
              {(options?.listing_statuses || []).map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
            <select className="r9-input" value={filters.battery_type} onChange={(e) => set("battery_type", e.target.value)} data-testid="admin-listings-type-select" aria-label="Battery type">
              <option value="">All battery types</option>
              {(options?.battery_types || []).map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
            <select className="r9-input" value={filters.sample} onChange={(e) => set("sample", e.target.value)} data-testid="admin-listings-sample-select" aria-label="Sample or real">
              <option value="">Real and sample</option>
              <option value="false">Real only</option>
              <option value="true">Sample only</option>
            </select>
            <input className="r9-input" placeholder="Pickup city" value={filters.city} onChange={(e) => set("city", e.target.value)} data-testid="admin-listings-city-input" aria-label="City" />
          </div>
          {orgId && (
            <p className="mt-3 inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1.5 text-sm font-semibold text-emerald-800" data-testid="admin-listings-supplier-chip">
              Supplier: {supplierName || "selected supplier"}
              <Link to="/admin/listings?view=all" aria-label="Clear supplier filter" data-testid="admin-listings-supplier-clear"><X className="h-4 w-4" /></Link>
            </p>
          )}
        </>
      )}
      {view === "all" && sample && (
        <div className="mt-4 rounded-xl border border-slate-300 bg-white p-4 text-sm text-slate-700" data-testid="sample-data-panel">
          <p><span className="font-bold text-slate-900">Sample stock:</span> <span data-testid="sample-data-count">{sample.sample_listings}</span> sample lots from {sample.sample_suppliers} internal sample suppliers. They show as "Sample lot" in the public stock list. There are also {sample.sample_requests} sample requests and {sample.sample_requirements} sample requirements from an internal sample buyer.</p>
          {sample.sample_listings > 0 && !confirmRemove && <button onClick={() => setConfirmRemove(true)} className="r9-btn r9-btn-outline mt-3 min-h-[44px] px-4 text-sm text-red-700" data-testid="sample-remove-button">Remove all sample data</button>}
          {sample.sample_listings === 0 && <button onClick={() => sampleAction("seed")} className="r9-btn r9-btn-outline mt-3 min-h-[44px] px-4 text-sm" data-testid="sample-add-button">Add sample stock</button>}
          {confirmRemove && (
            <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3">
              <p className="font-semibold text-slate-900">Remove all sample lots, sample suppliers, the sample buyer and its sample requests and requirements? Real records are not touched.</p>
              <div className="mt-2 flex gap-2">
                <button onClick={() => sampleAction("remove")} className="r9-btn r9-btn-danger min-h-[44px] px-4 text-sm" data-testid="sample-remove-confirm">Yes, remove sample data</button>
                <button onClick={() => setConfirmRemove(false)} className="r9-btn r9-btn-outline min-h-[44px] px-4 text-sm" data-testid="sample-remove-cancel">Cancel</button>
              </div>
            </div>
          )}
        </div>
      )}
      <div className="mt-6">
        {error && <p className="text-red-600" data-testid="admin-listings-error">{error}</p>}
        {!data && !error && <Loader2 className="mx-auto mt-10 h-8 w-8 animate-spin text-emerald-700" />}
        {data && (
          <>
            <p className="mb-3 text-sm text-slate-500" data-testid="admin-listings-count">{view === "review" ? `${data.total} waiting, oldest first` : `${data.total} ${data.total === 1 ? "listing" : "listings"}`}</p>
            {data.items.length === 0
              ? <p className="r9-card p-6 text-base text-slate-500" data-testid="admin-listings-empty">{view === "review" ? "No listings are waiting for review." : "No listings match."}</p>
              : <ul className="r9-card divide-y divide-slate-100 overflow-hidden" data-testid="admin-listings-list">{data.items.map((l) => <li key={l.id}><ListingRow listing={l} to={`/admin/listings/${l.id}`} supplierName={l.supplier?.name} /></li>)}</ul>}
          </>
        )}
      </div>
    </div>
  );
}
