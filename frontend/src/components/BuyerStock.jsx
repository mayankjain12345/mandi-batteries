import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Loader2, Search, SlidersHorizontal, X } from "lucide-react";
import { api, errorMessage, useOptions } from "@/lib/api";
import { StockCard } from "@/components/Stock";

const EMPTY = { category: "", battery_type: "", brand: "", condition: "", min_quantity: "", quantity_unit: "units", band: "" };

const Select = ({ label, value, onChange, items, any, testId }) => (
  <label className="block">
    <span className="mb-1.5 block text-sm font-semibold text-slate-800">{label}</span>
    <select className="r9-input" value={value} onChange={(e) => onChange(e.target.value)} data-testid={testId}>
      <option value="">{any}</option>
      {items.map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}
    </select>
  </label>
);

export const BuyerStock = ({ verified }) => {
  const options = useOptions();
  const [q, setQ] = useState("");
  const [applied, setApplied] = useState({ ...EMPTY, q: "" });
  const [draft, setDraft] = useState(EMPTY);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setItems(null);
    setError("");
    const params = Object.fromEntries(Object.entries(applied).filter(([k, v]) => v !== "" && (k !== "quantity_unit" || applied.min_quantity)));
    api.get("/buyer/stock", { params }).then((r) => setItems(r.data.items)).catch((e) => { setError(errorMessage(e)); setItems([]); });
  }, [applied]);

  const set = (k, v) => setDraft((d) => ({ ...d, [k]: v, ...(k === "category" ? { battery_type: "" } : {}) }));
  const count = Object.entries(applied).filter(([k, v]) => v && !["q", "quantity_unit"].includes(k)).length;
  const apply = (next = draft) => { setApplied({ ...next, q: q.trim() }); setOpen(false); };
  const clear = () => { setDraft(EMPTY); setQ(""); setApplied({ ...EMPTY, q: "" }); setOpen(false); };
  const subTypes = (options?.battery_types || []).filter((b) => !draft.category || b.id.startsWith(draft.category));

  return (
    <div data-testid="buyer-stock">
      <form onSubmit={(e) => { e.preventDefault(); setApplied((a) => ({ ...a, q: q.trim() })); }} className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
          <input className="r9-input pl-10" placeholder="Search lots, e.g. inverter 150 Ah" value={q} onChange={(e) => setQ(e.target.value)} data-testid="stock-search-input" />
        </div>
        <button type="submit" className="r9-btn r9-btn-dark px-4" data-testid="stock-search-button">Search</button>
        <button type="button" onClick={() => { setDraft(Object.fromEntries(Object.keys(EMPTY).map((k) => [k, applied[k]]))); setOpen(true); }} className="r9-btn r9-btn-outline px-4" data-testid="stock-filter-button">
          <SlidersHorizontal className="h-5 w-5" /> <span className="hidden sm:inline">Filters</span>{count > 0 && <span className="rounded-full bg-emerald-700 px-2 text-xs font-bold text-white" data-testid="stock-filter-count">{count}</span>}
        </button>
      </form>

      {open && options && (
        <div className="fixed inset-0 z-50 bg-black/40 md:static md:z-auto md:mt-3 md:bg-transparent" onClick={() => setOpen(false)}>
          <div onClick={(e) => e.stopPropagation()} className="absolute inset-x-0 bottom-0 max-h-[88vh] overflow-y-auto rounded-t-2xl bg-white p-5 md:static md:max-h-none md:rounded-xl md:border md:border-slate-200" data-testid="stock-filter-sheet">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">Filters</h3>
              <button type="button" onClick={() => setOpen(false)} className="flex h-11 w-11 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100" aria-label="Close filters" data-testid="stock-filter-close"><X className="h-5 w-5" /></button>
            </div>
            <div className="mt-3 grid gap-4 md:grid-cols-3">
              <Select label="Battery type" value={draft.category} onChange={(v) => set("category", v)} items={options.battery_categories} any="All types" testId="filter-category-select" />
              <Select label="Sub-type" value={draft.battery_type} onChange={(v) => set("battery_type", v)} items={subTypes} any="All sub-types" testId="filter-type-select" />
              <Select label="Condition" value={draft.condition} onChange={(v) => set("condition", v)} items={options.conditions} any="Any condition" testId="filter-condition-select" />
              <label className="block">
                <span className="mb-1.5 block text-sm font-semibold text-slate-800">Brand</span>
                <input className="r9-input" placeholder="e.g. Exide" value={draft.brand} onChange={(e) => set("brand", e.target.value)} data-testid="filter-brand-input" />
              </label>
              <div>
                <span className="mb-1.5 block text-sm font-semibold text-slate-800">Minimum quantity</span>
                <div className="flex gap-2">
                  <input className="r9-input flex-1" inputMode="decimal" placeholder="e.g. 100" value={draft.min_quantity} onChange={(e) => set("min_quantity", e.target.value.replace(/[^0-9.]/g, ""))} data-testid="filter-min-quantity-input" />
                  <select className="r9-input w-28" value={draft.quantity_unit} onChange={(e) => set("quantity_unit", e.target.value)} aria-label="Quantity unit" data-testid="filter-quantity-unit-select">
                    <option value="units">units</option><option value="kg">kg</option><option value="tons">tons</option>
                  </select>
                </div>
              </div>
              {verified
                ? <Select label="Distance from your registered location" value={draft.band} onChange={(v) => set("band", v)} items={options.distance_bands} any="Any distance" testId="filter-band-select" />
                : <p className="self-end rounded-lg bg-slate-100 p-3 text-sm text-slate-600" data-testid="filter-band-locked">Distance filter opens after your account is verified.</p>}
            </div>
            <div className="mt-5 flex gap-3">
              <button type="button" onClick={() => apply()} className="r9-btn r9-btn-primary flex-1 md:flex-none" data-testid="stock-filter-apply">Show results</button>
              <button type="button" onClick={clear} className="r9-btn r9-btn-outline" data-testid="stock-filter-clear">Clear all</button>
            </div>
          </div>
        </div>
      )}

      {error && <p className="mt-4 text-sm font-medium text-red-600" data-testid="stock-error">{error}</p>}
      {!items && <Loader2 className="mx-auto my-10 h-7 w-7 animate-spin text-emerald-700" />}
      {items && !error && items.length > 0 && verified && <p className="mt-4 text-sm font-semibold text-slate-600" data-testid="stock-order-note">Nearest first</p>}
      {items && items.length === 0 && !error && (
        <div className="r9-card mt-3 p-6" data-testid="stock-no-results">
          <p className="text-lg font-bold text-slate-900">No lots match this.</p>
          <p className="mt-1 text-base text-slate-600">{verified ? "Tell R9 what you need and the team will look for it." : "Try fewer filters. After your account is verified you can post what you need to R9."}</p>
          <div className="mt-4 flex flex-col gap-3 sm:flex-row">
            {verified && <Link to="/buyer/requirements/new" className="r9-btn r9-btn-primary" data-testid="no-results-post-requirement">Post a requirement</Link>}
            <button type="button" onClick={clear} className="r9-btn r9-btn-outline" data-testid="no-results-clear">Clear filters</button>
          </div>
        </div>
      )}
      {items && items.length > 0 && (
        <div className="mt-3 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4" data-testid="stock-grid">
          {items.map((lot) => <StockCard key={lot.lot_id} lot={lot} to={`/buyer/stock/${lot.lot_id}`} />)}
        </div>
      )}
    </div>
  );
};
