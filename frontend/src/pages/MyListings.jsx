import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Loader2, Plus } from "lucide-react";
import { api, errorMessage, useOptions } from "@/lib/api";
import { ListingRow } from "@/components/ListingBits";

export default function MyListings() {
  const options = useOptions();
  const [params, setParams] = useSearchParams();
  const status = params.get("status") || "";
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api.get("/supplier/listings", { params: status ? { status } : {} }).then((r) => setData(r.data)).catch((e) => setError(errorMessage(e)));
  }, [status]);

  const total = data ? Object.values(data.counts).reduce((a, b) => a + b, 0) : 0;
  const tabs = [{ id: "", label: "All", count: total }, ...(options?.listing_statuses || []).map((s) => ({ ...s, count: data?.counts[s.id] ?? 0 }))];

  return (
    <div className="mx-auto max-w-3xl" data-testid="my-listings-page">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-extrabold tracking-tight text-[#132A1C] sm:text-4xl">My listings</h1>
        <Link to="/supplier/add-stock" className="r9-btn r9-btn-primary min-h-[48px] px-4" data-testid="my-listings-add-stock-button"><Plus className="h-5 w-5" /> Add stock</Link>
      </div>
      <div className="-mx-4 mt-6 flex gap-2 overflow-x-auto px-4 pb-2 sm:mx-0 sm:flex-wrap sm:px-0" role="tablist" data-testid="listing-status-tabs">
        {tabs.map((t) => (
          <button key={t.id} role="tab" aria-selected={status === t.id} onClick={() => setParams(t.id ? { status: t.id } : {})} data-testid={`listing-tab-${t.id || "all"}`}
            className={`min-h-[44px] shrink-0 rounded-lg px-4 text-sm font-semibold transition-colors ${status === t.id ? "bg-emerald-700 text-white" : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}>
            {t.label} <span data-testid={`listing-tab-count-${t.id || "all"}`}>({t.count})</span>
          </button>
        ))}
      </div>
      <div className="mt-4">
        {error && <p className="text-red-600" data-testid="my-listings-error">{error}</p>}
        {!data && !error && <Loader2 className="mx-auto mt-10 h-8 w-8 animate-spin text-emerald-700" />}
        {data && data.items.length === 0 && (
          <div className="r9-card p-6 text-base text-slate-600" data-testid="my-listings-empty">
            {status ? "No listings with this status." : "You have not added any stock yet. Tap Add stock to list your batteries."}
          </div>
        )}
        {data && data.items.length > 0 && (
          <ul className="r9-card divide-y divide-slate-100 overflow-hidden" data-testid="my-listings-list">
            {data.items.map((l) => (
              <li key={l.id}>
                <ListingRow listing={l} to={`/supplier/listings/${l.id}`} />
                {l.status === "rejected" && l.rejection_reason && <p className="break-words bg-red-50 px-5 py-2 text-sm text-red-800" data-testid={`listing-row-reason-${l.id}`}>Reason: {l.rejection_reason}</p>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
