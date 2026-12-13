import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { api, errorMessage, formatDate, labelOf, quantityText, useOptions } from "@/lib/api";
import { RequestBadge, requirementQty } from "@/pages/MyRequests";

const ALLOC_WORDS = { active: "Reserved", released: "Released", sold: "Sold" };

export const AllocationList = ({ items, showBuyer = true }) => (
  <ul className="divide-y divide-slate-100" data-testid="allocation-list">
    {items.map((a) => (
      <li key={a.id} className="py-3 text-sm" data-testid={`allocation-row-${a.id}`}>
        <p className="font-semibold text-slate-900">{a.quantity_label} <span className="font-normal text-slate-600">· {ALLOC_WORDS[a.status]}</span></p>
        <p className="text-xs text-slate-600">
          Lot <Link to={`/admin/listings/${a.listing_id}`} className="font-mono font-semibold text-emerald-700 underline">{a.lot_id}</Link>
          {" · "}Request <Link to={`/admin/requests/${a.request_id}`} className="font-mono font-semibold text-emerald-700 underline">{a.request_code}</Link>
          {showBuyer && a.buyer_name ? ` · ${a.buyer_name}` : ""} · {formatDate(a.created_at)}
        </p>
      </li>
    ))}
  </ul>
);

// Supplier record: allocations of their lots. Buyer record: their requests and requirements.
export const OrgActivity = ({ org }) => {
  const options = useOptions();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api.get(`/admin/organisations/${org.id}/activity`).then((r) => setData(r.data)).catch((e) => setError(errorMessage(e)));
  }, [org.id]);

  if (error) return <p className="text-sm font-medium text-red-600" data-testid="org-activity-error">{error}</p>;
  if (!data) return <Loader2 className="mx-auto h-6 w-6 animate-spin text-emerald-700" />;
  if (org.kind === "supplier") {
    return (
      <section className="r9-card p-5 sm:p-6" data-testid="org-allocations">
        <h2 className="text-base font-bold text-slate-900 md:text-lg">Allocations of this supplier's lots</h2>
        {data.allocations.length === 0 ? <p className="mt-2 text-sm text-slate-500" data-testid="org-allocations-empty">None of this supplier's lots has been allocated to a request yet.</p> : <AllocationList items={data.allocations} />}
      </section>
    );
  }
  return (
    <>
      <section className="r9-card p-5 sm:p-6" data-testid="org-requests">
        <h2 className="text-base font-bold text-slate-900 md:text-lg">Requests ({data.requests.length})</h2>
        {data.requests.length === 0 && <p className="mt-2 text-sm text-slate-500" data-testid="org-requests-empty">This buyer has not requested any lot yet.</p>}
        <ul className="divide-y divide-slate-100">
          {data.requests.map((r) => (
            <li key={r.id}>
              <Link to={`/admin/requests/${r.id}`} className="flex items-center gap-3 py-3" data-testid={`org-request-${r.id}`}>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-slate-900">{r.lot_title}</p>
                  <p className="font-mono text-xs text-slate-500">{r.request_id}</p>
                  <p className="text-xs text-slate-600">{quantityText(r)} · {formatDate(r.created_at)}</p>
                </div>
                <RequestBadge status={r.status} label={labelOf(options?.request_statuses, r.status)} />
              </Link>
            </li>
          ))}
        </ul>
      </section>
      <section className="r9-card p-5 sm:p-6" data-testid="org-requirements">
        <h2 className="text-base font-bold text-slate-900 md:text-lg">Requirements ({data.requirements.length})</h2>
        {data.requirements.length === 0 && <p className="mt-2 text-sm text-slate-500" data-testid="org-requirements-empty">This buyer has not posted any requirement yet.</p>}
        <ul className="divide-y divide-slate-100">
          {data.requirements.map((r) => (
            <li key={r.id}>
              <Link to={`/admin/requirements/${r.id}`} className="flex items-center gap-3 py-3" data-testid={`org-requirement-${r.id}`}>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-slate-900">{labelOf(options?.battery_types, r.battery_type)}</p>
                  <p className="font-mono text-xs text-slate-500">{r.requirement_id}</p>
                  <p className="text-xs text-slate-600">{requirementQty(options, r)} · {formatDate(r.created_at)}</p>
                </div>
                <RequestBadge status={r.status} label={labelOf(options?.requirement_statuses, r.status)} />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
};
