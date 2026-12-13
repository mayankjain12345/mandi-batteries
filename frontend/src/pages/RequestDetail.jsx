import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage, formatDate, labelOf, quantityText, useOptions } from "@/lib/api";
import { deliveryText, timelineText } from "@/components/DeliveryFields";
import { RequestBadge, requirementQty } from "@/pages/MyRequests";

const Row = ({ label, children, testId }) => (
  <div className="py-3"><dt className="text-sm font-semibold text-slate-600">{label}</dt><dd className="mt-0.5 whitespace-pre-wrap break-words text-base text-slate-900" data-testid={testId}>{children}</dd></div>
);

// kind: "request" (a lot request) or "requirement" (material that is not listed)
export default function RequestDetail({ kind }) {
  const { id } = useParams();
  const options = useOptions();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const isRequest = kind === "request";
  const base = isRequest ? `/buyer/requests/${id}` : `/buyer/requirements/${id}`;

  useEffect(() => {
    api.get(base).then((r) => setData(r.data)).catch((e) => setError(errorMessage(e)));
  }, [base]);

  const act = async () => {
    setBusy(true);
    try {
      const { data: d } = await api.post(`${base}/${isRequest ? "cancel" : "close"}`);
      setData(d);
      setConfirm(false);
      toast.success(isRequest ? "Request cancelled." : "Requirement closed.");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const r = data && (isRequest ? data.request : data.requirement);
  const canAct = r && (isRequest ? r.can_cancel : ["open", "sourcing"].includes(r.status));
  return (
    <div className="mx-auto max-w-2xl" data-testid={`${kind}-detail-page`}>
      <Link to="/buyer/requests" className="inline-flex min-h-[44px] items-center gap-1 text-sm font-semibold text-slate-600" data-testid="request-back-link"><ArrowLeft className="h-4 w-4" /> My requests</Link>
      {error && <p className="r9-card mt-4 p-6 text-base text-slate-700" data-testid="request-error">{error}</p>}
      {!data && !error && <Loader2 className="mx-auto mt-16 h-8 w-8 animate-spin text-emerald-700" />}
      {r && (
        <>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <RequestBadge status={r.status} testId="request-status"
              label={r.status_label} />
            <span className="font-mono text-sm font-semibold text-emerald-700" data-testid="request-id">{isRequest ? r.request_id : r.requirement_id}</span>
          </div>
          <h1 className="mt-2 break-words text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl" data-testid="request-title">{isRequest ? r.lot_title : labelOf(options?.battery_types, r.battery_type)}</h1>
          {isRequest && r.coverage_text && (
            <p className={`mt-3 rounded-lg border p-3 text-base font-semibold ${r.coverage === "full" ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-amber-200 bg-amber-50 text-amber-900"}`} data-testid="request-coverage">{r.coverage_text}</p>
          )}
          {isRequest && r.buyer_message && (
            <div className="mt-3 rounded-lg border border-slate-200 bg-white p-4" data-testid="request-buyer-message">
              <p className="r9-label">Message from R9</p>
              <p className="mt-1 whitespace-pre-wrap break-words text-base text-slate-900">{r.buyer_message}</p>
            </div>
          )}

          <dl className="r9-card mt-5 divide-y divide-slate-100 px-5">
            {isRequest && <Row label="Lot" testId="request-lot"><Link to={`/buyer/stock/${r.lot_id}`} className="font-mono font-semibold text-emerald-700 underline" data-testid="request-lot-link">{r.lot_id}</Link></Row>}
            <Row label="Quantity you need" testId="request-quantity">{isRequest ? quantityText(r) : requirementQty(options, r)}</Row>
            <Row label="Deliver to" testId="request-delivery">{deliveryText(r.delivery)}</Row>
            <Row label="Needed" testId="request-timeline">{timelineText(options, r)}</Row>
            {r.notes && <Row label="Your notes" testId="request-notes">{r.notes}</Row>}
            <Row label="Sent on" testId="request-created">{formatDate(r.created_at)}</Row>
          </dl>

          <h2 className="r9-label mt-6">Status so far</h2>
          <ol className="mt-3 space-y-4" data-testid="request-timeline-list">
            {data.timeline.map((s, i) => (
              <li key={i} className="border-l-2 border-emerald-300 pl-4"><p className="text-base font-semibold text-slate-900">{s.label}</p><p className="text-xs text-slate-500">{formatDate(s.at)}</p></li>
            ))}
          </ol>

          {canAct && !confirm && (
            <button onClick={() => setConfirm(true)} className="r9-btn r9-btn-outline mt-6 w-full sm:w-auto" data-testid="request-cancel-open-button">{isRequest ? "Cancel this request" : "Close this requirement"}</button>
          )}
          {canAct && confirm && (
            <div className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4" data-testid="request-cancel-confirm">
              <p className="text-base font-semibold text-slate-900">{isRequest ? "Cancel this request? R9 will stop working on it." : "Close this requirement? R9 will stop looking for this material."}</p>
              <div className="mt-3 flex flex-col gap-3 sm:flex-row">
                <button onClick={act} disabled={busy} className="r9-btn r9-btn-danger" data-testid="request-cancel-yes-button">{busy && <Loader2 className="h-5 w-5 animate-spin" />} {isRequest ? "Yes, cancel it" : "Yes, close it"}</button>
                <button onClick={() => setConfirm(false)} className="r9-btn r9-btn-outline" data-testid="request-cancel-no-button">Keep it</button>
              </div>
            </div>
          )}
          {isRequest && !canAct && !["closed", "cancelled"].includes(r.status) && <p className="mt-6 rounded-lg bg-slate-100 p-4 text-base text-slate-700" data-testid="request-in-progress-note">R9 is working on this request, so it cannot be cancelled here. To change or cancel it, contact R9.</p>}
        </>
      )}
    </div>
  );
}
