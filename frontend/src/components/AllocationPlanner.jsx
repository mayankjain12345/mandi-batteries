import { useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, Loader2, Search } from "lucide-react";
import { api, errorMessage, labelOf, useOptions } from "@/lib/api";

// Quantities travel in the request's base unit (units or kg). Weight is typed in tons when the buyer asked in tons.
export const AllocationPlanner = ({ request, onDone }) => {
  const options = useOptions();
  const [plan, setPlan] = useState(null);
  const [take, setTake] = useState({});
  const [widen, setWiden] = useState(false);
  const [moveTo, setMoveTo] = useState("matching");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const tons = request.basis === "kg" && request.weight_unit === "tons";
  const factor = tons ? 1000 : 1;
  const unit = request.basis === "units" ? "units" : tons ? "tons" : "kg";
  const show = (q) => Number((q / factor).toFixed(3));

  const suggest = async (wide = widen) => {
    setBusy("suggest");
    setError("");
    try {
      const { data } = await api.get(`/admin/requests/${request.id}/suggest`, { params: { widen: wide } });
      setPlan(data);
      setTake(Object.fromEntries(data.candidates.filter((c) => c.suggested > 0).map((c) => [c.listing_id, String(show(c.suggested))])));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy("");
    }
  };

  const total = Object.values(take).reduce((s, v) => s + (Number(v) || 0), 0);
  const need = plan ? show(plan.to_cover) : 0;
  const short = Math.max(0, Number((need - total).toFixed(3)));
  const tooMuch = plan && total > need + 1e-9;
  const over = plan ? plan.candidates.filter((c) => (Number(take[c.listing_id]) || 0) > show(c.available) + 1e-9) : [];

  const confirm = async () => {
    setBusy("confirm");
    setError("");
    try {
      const items = Object.entries(take).filter(([, v]) => Number(v) > 0).map(([listing_id, v]) => ({ listing_id, quantity: Number(v) * factor }));
      const { data } = await api.post(`/admin/requests/${request.id}/allocations`, { items, move_to: moveTo || null });
      setPlan(null);
      onDone(data);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy("");
    }
  };

  return (
    <section className="r9-card p-5 sm:p-6" data-testid="allocation-planner">
      <h2 className="text-base font-bold text-slate-900 md:text-lg">Find lots for this request</h2>
      <p className="mt-1 text-sm text-slate-600">Suggests live lots of the same battery type, the requested lot first, then nearest to the delivery location.</p>
      <label className="mt-3 flex min-h-[44px] items-center gap-2 text-sm font-semibold text-slate-800">
        <input type="checkbox" className="h-5 w-5 accent-emerald-700" checked={widen} onChange={(e) => { setWiden(e.target.checked); if (plan) suggest(e.target.checked); }} data-testid="planner-widen-checkbox" />
        Include other battery types
      </label>
      <button onClick={() => suggest()} disabled={!!busy} className="r9-btn r9-btn-primary mt-2 w-full sm:w-auto" data-testid="planner-suggest-button">
        {busy === "suggest" ? <Loader2 className="h-5 w-5 animate-spin" /> : <Search className="h-5 w-5" />} {plan ? "Suggest again" : "Suggest lots"}
      </button>
      {error && <p className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-700" data-testid="planner-error">{error}</p>}

      {plan && (
        <div className="mt-5" data-testid="planner-plan">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg bg-slate-100 p-3"><p className="text-xs font-semibold text-slate-600">Still to cover</p><p className="text-lg font-bold text-slate-900" data-testid="planner-need">{need} {unit}</p></div>
            <div className="rounded-lg bg-emerald-50 p-3"><p className="text-xs font-semibold text-emerald-800">Chosen</p><p className="text-lg font-bold text-emerald-900" data-testid="planner-total">{Number(total.toFixed(3))} {unit}</p></div>
            <div className={`rounded-lg p-3 ${short > 0 ? "bg-amber-50" : "bg-slate-100"}`}><p className="text-xs font-semibold text-slate-600">Shortfall</p><p className={`text-lg font-bold ${short > 0 ? "text-amber-800" : "text-slate-900"}`} data-testid="planner-shortfall">{short > 0 ? `${short} ${unit}` : "None"}</p></div>
          </div>
          {short > 0 && <p className="mt-2 flex items-start gap-2 text-sm font-medium text-amber-800" data-testid="planner-shortfall-note"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> Live lots do not cover the full request. You can still allocate what is there.</p>}
          {tooMuch && <p className="mt-2 flex items-start gap-2 text-sm font-medium text-red-700" data-testid="planner-too-much-note"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> You have chosen more than the request still needs. Reduce the quantities.</p>}
          {plan.candidates.length === 0 && <p className="mt-4 text-sm text-slate-600" data-testid="planner-empty">No live lots match. Try including other battery types.</p>}
          <ul className="mt-4 divide-y divide-slate-100 rounded-lg border border-slate-200" data-testid="planner-candidates">
            {plan.candidates.map((c) => {
              const bad = over.includes(c);
              return (
                <li key={c.listing_id} className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center" data-testid={`planner-lot-${c.lot_id}`}>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-slate-900">{c.title}</p>
                    <p className="mt-0.5 text-xs text-slate-600">
                      <Link to={`/admin/listings/${c.listing_id}`} className="font-mono font-semibold text-emerald-700 underline">{c.lot_id}</Link>
                      {c.is_requested_lot && <span className="ml-2 rounded bg-emerald-700 px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">Requested lot</span>}
                      {c.is_sample && <span className="ml-2 rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">Sample</span>}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600">{c.supplier_name} · {c.supplier_city} {c.pickup_pincode} · <span className="font-semibold">{c.km} km</span> · {labelOf(options?.battery_types, c.battery_type)}</p>
                    <p className="mt-0.5 text-xs font-semibold text-slate-800">Free: {show(c.available)} {unit}</p>
                  </div>
                  <div className="sm:w-40">
                    <label className="text-xs font-semibold text-slate-600" htmlFor={`take-${c.listing_id}`}>Take ({unit})</label>
                    <input id={`take-${c.listing_id}`} inputMode="decimal" className={`r9-input ${bad ? "border-red-500" : ""}`} value={take[c.listing_id] || ""} placeholder="0"
                      onChange={(e) => setTake((t) => ({ ...t, [c.listing_id]: e.target.value.replace(/[^0-9.]/g, "") }))} data-testid={`planner-take-${c.lot_id}`} />
                    {bad && <p className="mt-1 text-xs font-medium text-red-600" data-testid={`planner-over-${c.lot_id}`}>More than is free.</p>}
                  </div>
                </li>
              );
            })}
          </ul>
          {plan.manual_check.length > 0 && (
            <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3" data-testid="planner-manual-check">
              <p className="text-sm font-bold text-slate-900">Needs manual check</p>
              <p className="text-xs text-slate-700">These lots have no quantity in {request.basis === "units" ? "units" : "weight"}, so they are not counted.</p>
              <ul className="mt-2 space-y-1 text-sm">
                {plan.manual_check.map((c) => <li key={c.listing_id}><Link to={`/admin/listings/${c.listing_id}`} className="font-mono font-semibold text-emerald-700 underline">{c.lot_id}</Link> · {c.title} · {c.km} km</li>)}
              </ul>
            </div>
          )}
          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
            {["new", "matching"].includes(request.status) && (
              <label className="block sm:w-56">
                <span className="mb-1 block text-xs font-semibold text-slate-600">After allocating, move request to</span>
                <select className="r9-input" value={moveTo} onChange={(e) => setMoveTo(e.target.value)} data-testid="planner-move-select">
                  <option value="matching">Matching</option><option value="offer_sent">Offer sent</option>
                </select>
              </label>
            )}
            <button onClick={confirm} disabled={!!busy || total <= 0 || over.length > 0 || tooMuch} className="r9-btn r9-btn-primary" data-testid="planner-confirm-button">{busy === "confirm" && <Loader2 className="h-5 w-5 animate-spin" />} Confirm allocation</button>
            <button onClick={() => setPlan(null)} disabled={!!busy} className="r9-btn r9-btn-outline" data-testid="planner-cancel-button">Cancel</button>
          </div>
        </div>
      )}
    </section>
  );
};
