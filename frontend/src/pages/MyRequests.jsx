import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { api, errorMessage, formatDate, labelOf, quantityText, useOptions } from "@/lib/api";

export const REQUEST_CLS = {
  new: "bg-amber-50 text-amber-800 border-amber-200", matching: "bg-sky-50 text-sky-800 border-sky-200", offer_sent: "bg-violet-50 text-violet-800 border-violet-200",
  confirmed: "bg-emerald-50 text-emerald-800 border-emerald-200", closed: "bg-slate-100 text-slate-700 border-slate-200", open: "bg-amber-50 text-amber-800 border-amber-200",
  cancelled: "bg-red-50 text-red-800 border-red-200", sourcing: "bg-sky-50 text-sky-800 border-sky-200", fulfilled: "bg-emerald-50 text-emerald-800 border-emerald-200",
};

export const RequestBadge = ({ status, label, testId }) => (
  <span className={`inline-flex shrink-0 items-center rounded-md border px-2.5 py-1 text-xs font-bold uppercase tracking-wider ${REQUEST_CLS[status]}`} data-testid={testId} data-status={status}>{label}</span>
);

export const requirementQty = (options, r) => `${Number(r.quantity).toLocaleString("en-IN")} ${labelOf(options?.requirement_units, r.unit)}${r.frequency === "per_month" ? " every month" : ", one time"}`;

export default function MyRequests() {
  const options = useOptions();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("requests");

  useEffect(() => {
    api.get("/buyer/requests").then((r) => setData(r.data)).catch((e) => setError(errorMessage(e)));
  }, []);

  if (error) return <p className="text-red-600" data-testid="requests-error">{error}</p>;
  if (!data) return <Loader2 className="mx-auto mt-20 h-8 w-8 animate-spin text-emerald-700" />;
  const tabs = [["requests", "Lot requests", data.requests.length], ["requirements", "Requirements", data.requirements.length]];

  return (
    <div className="mx-auto max-w-3xl" data-testid="my-requests-page">
      <h1 className="text-3xl font-bold tracking-tight text-slate-900">My requests</h1>
      <p className="mt-1 text-base text-slate-600">Everything you have asked R9 for. The R9 team handles each one and updates the status here.</p>
      <div className="mt-5 flex gap-2">
        {tabs.map(([id, label, n]) => (
          <button key={id} onClick={() => setTab(id)} data-testid={`requests-tab-${id}`}
            className={`min-h-[48px] flex-1 rounded-lg border px-3 text-base font-semibold transition-colors sm:flex-none sm:px-5 ${tab === id ? "border-emerald-700 bg-emerald-700 text-white" : "border-slate-300 bg-white text-slate-700"}`}>
            {label} <span data-testid={`requests-tab-count-${id}`}>({n})</span>
          </button>
        ))}
      </div>

      {tab === "requests" && (data.requests.length === 0
        ? <div className="r9-card mt-4 p-6" data-testid="requests-empty"><p className="text-base text-slate-600">You have not requested any lot yet.</p><Link to="/buyer" className="r9-btn r9-btn-primary mt-4" data-testid="requests-empty-stock-link">See live stock</Link></div>
        : (
          <ul className="r9-card mt-4 divide-y divide-slate-100 overflow-hidden" data-testid="requests-list">
            {data.requests.map((r) => (
              <li key={r.id}>
                <Link to={`/buyer/requests/${r.id}`} className="flex min-h-[88px] items-center gap-3 px-4 py-3 transition-colors hover:bg-emerald-50/50 sm:px-5" data-testid={`request-row-${r.id}`}>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-base font-bold text-slate-900">{r.lot_title}</p>
                    <p className="mt-0.5 font-mono text-xs text-slate-500">{r.request_id}</p>
                    <p className="font-mono text-xs text-slate-500">Lot {r.lot_id}</p>
                    <p className="mt-0.5 truncate text-sm text-slate-500">{quantityText(r)} · {formatDate(r.created_at)}</p>
                    {r.coverage_text && <p className="mt-0.5 text-sm font-semibold text-emerald-800" data-testid={`request-row-coverage-${r.id}`}>{r.coverage_text}</p>}
                  </div>
                  <RequestBadge status={r.status} label={r.status_label} testId={`request-row-status-${r.id}`} />
                </Link>
              </li>
            ))}
          </ul>
        ))}

      {tab === "requirements" && (data.requirements.length === 0
        ? <div className="r9-card mt-4 p-6" data-testid="requirements-empty"><p className="text-base text-slate-600">You have not posted any requirement yet. Post one when you need material that is not listed.</p><Link to="/buyer/requirements/new" className="r9-btn r9-btn-primary mt-4" data-testid="requirements-empty-post-link">Post a requirement</Link></div>
        : (
          <ul className="r9-card mt-4 divide-y divide-slate-100 overflow-hidden" data-testid="requirements-list">
            {data.requirements.map((r) => (
              <li key={r.id}>
                <Link to={`/buyer/requirements/${r.id}`} className="flex min-h-[88px] items-center gap-3 px-4 py-3 transition-colors hover:bg-emerald-50/50 sm:px-5" data-testid={`requirement-row-${r.id}`}>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-base font-bold text-slate-900">{labelOf(options?.battery_types, r.battery_type)}</p>
                    <p className="mt-0.5 truncate font-mono text-xs text-slate-500">{r.requirement_id}</p>
                    <p className="mt-0.5 truncate text-sm text-slate-500">{requirementQty(options, r)} · {formatDate(r.created_at)}</p>
                  </div>
                  <RequestBadge status={r.status} label={r.status_label} testId={`requirement-row-status-${r.id}`} />
                </Link>
              </li>
            ))}
          </ul>
        ))}
    </div>
  );
}
