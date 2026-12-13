import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { api, errorMessage, formatDate, labelOf, quantityText, useOptions } from "@/lib/api";
import { RequestBadge, requirementQty } from "@/pages/MyRequests";

const STAGES = ["new", "matching", "offer_sent", "confirmed", "closed", "cancelled"];
const day = (iso) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });

const RequestCard = ({ r }) => (
  <Link to={`/admin/requests/${r.id}`} className="r9-lift block rounded-lg border border-slate-200 bg-white p-3" data-testid={`pipeline-card-${r.id}`}>
    <p className="flex flex-wrap items-center gap-x-2 font-mono text-xs font-semibold text-emerald-700">{r.request_id}{r.is_sample && <span className="rounded bg-slate-900 px-1.5 py-0.5 font-sans text-[10px] font-bold uppercase text-white">Sample</span>}</p>
    <p className="mt-1 line-clamp-2 break-words text-sm font-bold text-slate-900">{r.lot_title}</p>
    <p className="mt-1 truncate text-xs text-slate-600">{r.buyer?.name}</p>
    <p className="mt-1 text-xs text-slate-600">{quantityText(r)} · {r.delivery.city}</p>
    <p className="mt-1 text-xs font-semibold text-slate-800">{r.covered > 0 ? `Covered ${r.covered_label} of ${r.requested_label}` : "Nothing allocated"} <span className="font-normal text-slate-500">· {day(r.created_at)}</span></p>
  </Link>
);

const Pipeline = () => {
  const options = useOptions();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState("new");

  useEffect(() => {
    const t = setTimeout(() => api.get("/admin/requests", { params: q.trim() ? { q: q.trim() } : {} }).then((r) => setData(r.data)).catch((e) => setError(errorMessage(e))), q ? 300 : 0);
    return () => clearTimeout(t);
  }, [q]);

  if (error) return <p className="mt-4 text-red-600" data-testid="admin-requests-error">{error}</p>;
  if (!data) return <Loader2 className="mx-auto mt-16 h-8 w-8 animate-spin text-emerald-700" />;
  const label = (s) => labelOf(options?.request_statuses, s);
  const of = (s) => data.requests.filter((r) => r.status === s);

  return (
    <div data-testid="requests-pipeline">
      <input className="r9-input mt-4 md:max-w-sm" placeholder="Search request ID, lot ID or lot title" value={q} onChange={(e) => setQ(e.target.value)} data-testid="pipeline-search-input" aria-label="Search requests" />
      {data.requests.length === 0 && <p className="r9-card mt-4 p-6 text-base text-slate-500" data-testid="admin-requests-empty">{q ? "No requests match this search." : "No buyer requests yet. They show here as soon as a buyer asks for a lot."}</p>}

      <div className="mt-4 hidden grid-cols-6 gap-2 lg:grid" data-testid="pipeline-board">
        {STAGES.map((s) => (
          <section key={s} className="min-w-0 rounded-xl bg-slate-100 p-2" data-testid={`pipeline-column-${s}`}>
            <h2 className="flex items-center justify-between text-sm font-bold text-slate-900">{label(s)} <span className="rounded-full bg-white px-2 py-0.5 text-xs" data-testid={`pipeline-count-${s}`}>{data.counts[s]}</span></h2>
            <div className="mt-3 space-y-2">
              {of(s).slice(0, 30).map((r) => <RequestCard key={r.id} r={r} />)}
              {of(s).length === 0 && <p className="py-4 text-center text-xs text-slate-500">None</p>}
              {of(s).length > 30 && <p className="text-center text-xs text-slate-500" data-testid={`pipeline-more-${s}`}>Showing the latest 30 of {of(s).length}. Use search to find older ones.</p>}
            </div>
          </section>
        ))}
      </div>

      <div className="mt-4 space-y-2 lg:hidden" data-testid="pipeline-groups">
        {STAGES.map((s) => (
          <section key={s} className="r9-card overflow-hidden">
            <button onClick={() => setOpen(open === s ? "" : s)} aria-expanded={open === s} className="flex min-h-[56px] w-full items-center justify-between px-4 text-left text-base font-bold text-slate-900" data-testid={`pipeline-group-${s}`}>
              {label(s)} <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-sm">{data.counts[s]}</span>
            </button>
            {open === s && (
              <div className="space-y-2 border-t border-slate-100 bg-slate-50 p-3">
                {of(s).slice(0, 30).map((r) => <RequestCard key={r.id} r={r} />)}
                {of(s).length === 0 && <p className="py-2 text-center text-sm text-slate-500">None</p>}
                {of(s).length > 30 && <p className="text-center text-xs text-slate-500">Showing the latest 30 of {of(s).length}. Use search to find older ones.</p>}
              </div>
            )}
          </section>
        ))}
      </div>
    </div>
  );
};

const TH = ({ children }) => <th className="px-4 py-3 text-xs font-bold uppercase tracking-wider text-slate-500">{children}</th>;

const Board = () => {
  const options = useOptions();
  const [f, setF] = useState({ status: "", battery_type: "", q: "" });
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const params = Object.fromEntries(Object.entries(f).filter(([, v]) => v.trim()));
    const t = setTimeout(() => api.get("/admin/requirements", { params }).then((r) => setData(r.data)).catch((e) => setError(errorMessage(e))), f.q ? 300 : 0);
    return () => clearTimeout(t);
  }, [f]);

  if (error) return <p className="mt-4 text-red-600" data-testid="admin-requests-error">{error}</p>;
  if (!data || !options) return <Loader2 className="mx-auto mt-16 h-8 w-8 animate-spin text-emerald-700" />;
  const label = (s) => labelOf(options.requirement_statuses, s);
  const rows = data.requirements;

  return (
    <div data-testid="requirements-board">
      <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
        <input className="r9-input" placeholder="Search buyer, city, ID or notes" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} data-testid="board-search-input" aria-label="Search requirements" />
        <select className="r9-input" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} data-testid="board-status-select" aria-label="Status">
          <option value="">All statuses</option>
          {options.requirement_statuses.map((s) => <option key={s.id} value={s.id}>{s.label} ({data.counts[s.id]})</option>)}
        </select>
        <select className="r9-input" value={f.battery_type} onChange={(e) => setF({ ...f, battery_type: e.target.value })} data-testid="board-type-select" aria-label="Battery type">
          <option value="">All battery types</option>
          {options.battery_types.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
        </select>
      </div>
      {rows.length === 0 ? <p className="r9-card mt-4 p-6 text-base text-slate-500" data-testid="admin-requests-empty">No requirements match.</p> : (
        <>
          <div className="r9-card mt-4 hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm" data-testid="admin-requests-table">
              <thead className="border-b border-slate-200 bg-slate-50"><tr><TH>ID</TH><TH>Battery type</TH><TH>Quantity</TH><TH>Buyer</TH><TH>Deliver to</TH><TH>Received</TH><TH>Status</TH></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <tr key={r.id} className="hover:bg-emerald-50/50" data-testid={`admin-request-row-${r.id}`}>
                    <td className="px-4 py-3"><Link to={`/admin/requirements/${r.id}`} className="whitespace-nowrap font-mono font-semibold text-emerald-700 underline" data-testid={`admin-request-link-${r.id}`}>{r.requirement_id}</Link></td>
                    <td className="px-4 py-3 font-semibold text-slate-900">{labelOf(options.battery_types, r.battery_type)}</td>
                    <td className="px-4 py-3 text-slate-800">{requirementQty(options, r)}</td>
                    <td className="px-4 py-3 text-slate-800">{r.buyer?.name}</td>
                    <td className="px-4 py-3 text-slate-600">{r.delivery.city} {r.delivery.pincode}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-slate-600">{formatDate(r.created_at)}</td>
                    <td className="px-4 py-3"><RequestBadge status={r.status} label={label(r.status)} testId={`admin-request-status-${r.id}`} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="r9-card mt-4 divide-y divide-slate-100 overflow-hidden md:hidden" data-testid="admin-requests-cards">
            {rows.map((r) => (
              <li key={r.id}>
                <Link to={`/admin/requirements/${r.id}`} className="block px-4 py-3" data-testid={`admin-request-card-${r.id}`}>
                  <p className="truncate text-base font-bold text-slate-900">{labelOf(options.battery_types, r.battery_type)}</p>
                  <p className="mt-0.5 font-mono text-xs text-slate-500">{r.requirement_id}</p>
                  <p className="mt-0.5 truncate text-sm text-slate-500">{[r.buyer?.name, requirementQty(options, r), r.delivery.city].filter(Boolean).join(" · ")}</p>
                  <div className="mt-1.5"><RequestBadge status={r.status} label={label(r.status)} /></div>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
};

export default function AdminRequests() {
  const [params, setParams] = useSearchParams();
  const tab = params.get("view") === "requirements" ? "requirements" : "requests";
  return (
    <div data-testid="admin-requests-page">
      <h1 className="text-3xl font-extrabold tracking-tight text-[#132A1C] sm:text-4xl">Requests</h1>
      <p className="mt-1 text-sm text-slate-600">What buyers have asked R9 for. Open one to find lots, allocate and move it along.</p>
      <div className="mt-5 flex gap-2">
        {[["requests", "Requests pipeline"], ["requirements", "Requirements board"]].map(([id, label]) => (
          <button key={id} onClick={() => setParams(id === "requests" ? {} : { view: id })} data-testid={`admin-requests-tab-${id}`}
            className={`min-h-[44px] flex-1 rounded-lg border px-4 text-sm font-semibold transition-colors sm:flex-none ${tab === id ? "border-emerald-700 bg-emerald-700 text-white" : "border-slate-300 bg-white text-slate-700"}`}>{label}</button>
        ))}
      </div>
      {tab === "requests" ? <Pipeline /> : <Board />}
    </div>
  );
}
