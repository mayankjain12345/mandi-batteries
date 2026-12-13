import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { AlertTriangle, ArrowLeft, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage, formatDate, labelOf, quantityText, useOptions } from "@/lib/api";
import { deliveryText, timelineText } from "@/components/DeliveryFields";
import { ListingRow } from "@/components/ListingBits";
import { StatusBadge } from "@/components/StatusBadge";
import { InternalNotes } from "@/components/InternalNotes";
import { AllocationPlanner } from "@/components/AllocationPlanner";
import { RequestBadge, requirementQty } from "@/pages/MyRequests";

const Row = ({ label, children, testId }) => (
  <div className="grid grid-cols-3 gap-3 py-2.5 text-sm"><dt className="font-semibold text-slate-600">{label}</dt><dd className="col-span-2 whitespace-pre-wrap break-words text-slate-900" data-testid={testId}>{children}</dd></div>
);
const REQUEST_MOVES = { new: ["matching", "offer_sent", "cancelled"], matching: ["new", "offer_sent", "confirmed", "cancelled"], offer_sent: ["matching", "confirmed", "cancelled"], confirmed: ["offer_sent", "closed", "cancelled"], closed: [], cancelled: [] };
const MOVE_HELP = { closed: "Closes the deal. Fully allocated lots become Sold; partly allocated lots get smaller.", cancelled: "Stops the request. Allocated quantity goes back to the lots." };

export const History = ({ items, labels }) => (
  <ol className="r9-card min-w-0 space-y-4 overflow-hidden p-5" data-testid="admin-request-history">
    {items.map((h) => (
      <li key={h.id} className="min-w-0 border-l-2 border-emerald-200 pl-4">
        <p className="break-words text-sm font-semibold text-slate-900">{h.from_status === h.to_status ? h.reason : h.from_status ? `${labels(h.from_status)} → ${labels(h.to_status)}` : labels(h.to_status)}</p>
        {h.from_status !== h.to_status && h.reason && <p className="break-words text-sm text-slate-700">{h.reason.replace(/_/g, " ")}</p>}
        {h.internal_note && <p className="break-words text-sm text-amber-800">Internal note: {h.internal_note}</p>}
        <p className="break-all text-xs text-slate-500">{h.actor_email} · {formatDate(h.at)}</p>
      </li>
    ))}
  </ol>
);

export const BuyerCard = ({ b }) => (
  <section className="r9-card px-5 py-3" data-testid="admin-request-buyer">
    <h2 className="r9-label py-2">Buyer</h2>
    {b ? (
      <dl className="divide-y divide-slate-100">
        <Row label="Company"><Link to={`/admin/organisations/${b.id}`} className="font-semibold text-emerald-700 underline" data-testid="admin-request-buyer-link">{b.name}</Link> <StatusBadge status={b.status} testId="admin-request-buyer-status" /></Row>
        <Row label="Contact">{b.contact_person}, {b.mobile}</Row>
        <Row label="Email">{b.email}</Row>
        <Row label="Registered location">{b.address}, {b.city}, {b.state} {b.pincode}</Row>
        <Row label="GST / PAN">{b.gstin} / {b.pan}</Row>
      </dl>
    ) : <p className="py-3 text-sm text-slate-500">Buyer record not found.</p>}
  </section>
);

export const StatusMover = ({ status, moves, labels, help = {}, onMove, testId = "status-mover" }) => {
  const [target, setTarget] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const go = async () => {
    setBusy(true);
    setError("");
    try {
      await onMove(target, note);
      setTarget("");
      setNote("");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="r9-card p-5 sm:p-6" data-testid={testId}>
      <h2 className="text-base font-bold text-slate-900 md:text-lg">Move to another stage</h2>
      {moves.length === 0 && <p className="mt-2 text-sm text-slate-500" data-testid="status-mover-finished">This is finished. It cannot be moved.</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        {moves.map((m) => (
          <button key={m} onClick={() => { setTarget(m); setError(""); }} aria-pressed={target === m} data-testid={`move-to-${m}`}
            className={`r9-btn min-h-[44px] px-4 text-sm ${target === m ? "r9-btn-dark" : "r9-btn-outline"} ${m === "cancelled" && target !== m ? "text-red-700" : ""}`}>{labels(m)}</button>
        ))}
      </div>
      {target && (
        <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4" data-testid="move-panel">
          <p className="text-sm font-bold text-slate-900">{labels(status)} → {labels(target)}</p>
          {help[target] && <p className="mt-1 text-sm text-slate-700">{help[target]}</p>}
          <label htmlFor="move-note" className="mt-3 block text-sm font-semibold text-slate-800">Internal note (optional, R9 team only)</label>
          <textarea id="move-note" rows={2} className="r9-input mt-1 py-3" value={note} onChange={(e) => setNote(e.target.value)} data-testid="move-note-input" />
          {error && <p className="mt-2 text-sm font-medium text-red-600" data-testid="move-error">{error}</p>}
          <div className="mt-3 flex gap-2">
            <button onClick={go} disabled={busy} className={`r9-btn flex-1 ${target === "cancelled" ? "r9-btn-danger" : "r9-btn-primary"}`} data-testid="move-confirm-button">{busy && <Loader2 className="h-5 w-5 animate-spin" />} Confirm</button>
            <button onClick={() => setTarget("")} disabled={busy} className="r9-btn r9-btn-outline" data-testid="move-cancel-button">Cancel</button>
          </div>
        </div>
      )}
    </section>
  );
};

export default function AdminRequestDetail() {
  const { id } = useParams();
  const options = useOptions();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState("");

  const load = (d) => { setData(d); setMessage(d.request.buyer_message || ""); };
  useEffect(() => {
    api.get(`/admin/requests/${id}`).then((r) => load(r.data)).catch((e) => setError(errorMessage(e)));
  }, [id]);

  if (error) return <p className="text-red-600" data-testid="admin-request-error">{error}</p>;
  if (!data) return <Loader2 className="mx-auto mt-20 h-8 w-8 animate-spin text-emerald-700" />;
  const r = data.request;
  const label = (s) => labelOf(options?.request_statuses, s);
  const open = !["closed", "cancelled"].includes(r.status);
  const active = data.allocations.filter((a) => a.status !== "released");

  const move = async (status, internal_note) => {
    const { data: d } = await api.post(`/admin/requests/${id}/status`, { status, internal_note });
    load(d);
    toast.success(`Moved to ${label(status)}.`);
  };
  const saveMessage = async () => {
    setBusy("message");
    try {
      load((await api.put(`/admin/requests/${id}/message`, { buyer_message: message })).data);
      toast.success("Message saved. The buyer can see it now.");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy("");
    }
  };
  const release = async (a) => {
    setBusy(a.id);
    try {
      load((await api.delete(`/admin/requests/${id}/allocations/${a.id}`)).data);
      toast.success(`Released ${a.quantity_label} back to ${a.lot_id}.`);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy("");
    }
  };

  return (
    <div data-testid="admin-request-detail-page">
      <Link to="/admin/requests" className="inline-flex min-h-[44px] items-center gap-1 text-sm font-semibold text-slate-600" data-testid="admin-request-back-link"><ArrowLeft className="h-4 w-4" /> Requests</Link>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <RequestBadge status={r.status} label={label(r.status)} testId="admin-request-status" />
        <span className="font-mono text-sm font-semibold text-emerald-700" data-testid="admin-request-id">{r.request_id}</span>
        {r.is_sample && <span className="rounded-md bg-slate-900 px-2 py-0.5 text-xs font-semibold text-white" data-testid="admin-request-sample-tag">Sample</span>}
      </div>
      <h1 className="mt-2 break-words text-2xl font-extrabold tracking-tight text-[#132A1C] sm:text-3xl" data-testid="admin-request-title">{r.lot_title}</h1>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <section className="r9-card px-5 py-3" data-testid="admin-request-details">
            <h2 className="r9-label py-2">Request</h2>
            <dl className="divide-y divide-slate-100">
              <Row label="Quantity" testId="admin-request-quantity">{quantityText(r)}</Row>
              <Row label="Covered" testId="admin-request-covered">{r.covered > 0 ? `${r.covered_label} of ${r.requested_label}` : "Nothing allocated yet"}</Row>
              <Row label="Deliver to" testId="admin-request-delivery">{deliveryText(r.delivery)}</Row>
              <Row label="Needed" testId="admin-request-timeline">{timelineText(options, r)}</Row>
              <Row label="Buyer notes" testId="admin-request-notes">{r.notes || "None"}</Row>
              <Row label="Received" testId="admin-request-created">{formatDate(r.created_at)}</Row>
            </dl>
          </section>

          <section data-testid="admin-request-lot">
            <h2 className="mb-2 text-base font-bold text-slate-900 md:text-lg">Requested lot</h2>
            {data.listing
              ? <div className="r9-card overflow-hidden"><ListingRow listing={data.listing} to={`/admin/listings/${data.listing.id}`} supplierName={data.listing.supplier?.name} /></div>
              : <p className="r9-card p-5 text-sm text-slate-500">Lot {r.lot_id} was not found.</p>}
          </section>

          <section className="r9-card p-5 sm:p-6" data-testid="admin-request-allocations">
            <h2 className="text-base font-bold text-slate-900 md:text-lg">Allocated lots</h2>
            {active.length === 0 && <p className="mt-2 text-sm text-slate-500" data-testid="allocations-empty">No lots allocated yet.</p>}
            <ul className="mt-2 divide-y divide-slate-100">
              {active.map((a) => (
                <li key={a.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center" data-testid={`allocation-${a.lot_id}`}>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-slate-900">{a.lot_title}</p>
                    <p className="text-xs text-slate-600"><Link to={`/admin/listings/${a.listing_id}`} className="font-mono font-semibold text-emerald-700 underline">{a.lot_id}</Link> · {a.supplier_name} · {a.supplier_city}{a.km != null ? ` · ${a.km} km` : ""}</p>
                    <p className="text-sm font-semibold text-slate-900">{a.quantity_label} <span className="font-normal text-slate-600">· {a.status === "sold" ? "Sold" : `Lot is ${labelOf(options?.listing_statuses, a.lot_status) || a.lot_status}`}</span></p>
                  </div>
                  {a.status === "active" && open && <button onClick={() => release(a)} disabled={!!busy} className="r9-btn r9-btn-outline min-h-[44px] px-4 text-sm text-red-700" data-testid={`allocation-release-${a.lot_id}`}>{busy === a.id && <Loader2 className="h-4 w-4 animate-spin" />} Release</button>}
                </li>
              ))}
            </ul>
          </section>

          {open && <AllocationPlanner request={r} onDone={(d) => { load(d); toast.success("Allocation confirmed."); }} />}

          <section>
            <h2 className="mb-2 text-base font-bold text-slate-900 md:text-lg">History</h2>
            <History items={data.history} labels={label} />
          </section>
        </div>

        <div className="min-w-0 space-y-6">
          <StatusMover status={r.status} moves={REQUEST_MOVES[r.status]} labels={label} help={MOVE_HELP} onMove={move} />
          <section className="r9-card p-5 sm:p-6" data-testid="buyer-message-section">
            <h2 className="text-base font-bold text-slate-900 md:text-lg">Message to buyer</h2>
            <p className="mt-2 flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-sm font-medium text-amber-900" data-testid="buyer-message-warning"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> The buyer sees this text. Do not include supplier names, locations or phone numbers.</p>
            <textarea rows={4} className="r9-input mt-3 py-3" placeholder="e.g. We have stock for your request. Our team will call you with the offer." value={message} onChange={(e) => setMessage(e.target.value)} data-testid="buyer-message-input" aria-label="Message to buyer" />
            <button onClick={saveMessage} disabled={busy === "message" || message === (r.buyer_message || "")} className="r9-btn r9-btn-dark mt-2 w-full" data-testid="buyer-message-save-button">{busy === "message" && <Loader2 className="h-5 w-5 animate-spin" />} Save message</button>
          </section>
          <BuyerCard b={data.buyer} />
          <InternalNotes entityType="request" entityId={r.id} />
        </div>
      </div>
    </div>
  );
}

export function AdminRequirementDetail() {
  const { id } = useParams();
  const options = useOptions();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api.get(`/admin/requirements/${id}`).then((r) => setData(r.data)).catch((e) => setError(errorMessage(e)));
  }, [id]);

  if (error) return <p className="text-red-600" data-testid="admin-request-error">{error}</p>;
  if (!data) return <Loader2 className="mx-auto mt-20 h-8 w-8 animate-spin text-emerald-700" />;
  const r = data.requirement;
  const label = (s) => labelOf(options?.requirement_statuses, s);
  const move = async (status, internal_note) => {
    setData((await api.post(`/admin/requirements/${id}/status`, { status, internal_note })).data);
    toast.success(`Status changed to ${label(status)}.`);
  };

  return (
    <div data-testid="admin-requirement-detail-page">
      <Link to="/admin/requests?view=requirements" className="inline-flex min-h-[44px] items-center gap-1 text-sm font-semibold text-slate-600" data-testid="admin-request-back-link"><ArrowLeft className="h-4 w-4" /> Requirements board</Link>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <RequestBadge status={r.status} label={label(r.status)} testId="admin-request-status" />
        <span className="font-mono text-sm font-semibold text-emerald-700" data-testid="admin-request-id">{r.requirement_id}</span>
        {r.is_sample && <span className="rounded-md bg-slate-900 px-2 py-0.5 text-xs font-semibold text-white">Sample</span>}
      </div>
      <h1 className="mt-2 break-words text-2xl font-extrabold tracking-tight text-[#132A1C] sm:text-3xl" data-testid="admin-request-title">{labelOf(options?.battery_types, r.battery_type)} requirement</h1>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <section className="r9-card px-5 py-3" data-testid="admin-request-details">
            <h2 className="r9-label py-2">Requirement</h2>
            <dl className="divide-y divide-slate-100">
              <Row label="Quantity" testId="admin-request-quantity">{requirementQty(options, r)}</Row>
              <Row label="Deliver to" testId="admin-request-delivery">{deliveryText(r.delivery)}</Row>
              <Row label="Needed" testId="admin-request-timeline">{timelineText(options, r)}</Row>
              <Row label="Buyer notes" testId="admin-request-notes">{r.notes || "None"}</Row>
              <Row label="Received" testId="admin-request-created">{formatDate(r.created_at)}</Row>
            </dl>
          </section>
          <section className="r9-card p-5 sm:p-6" data-testid="requirement-candidates">
            <h2 className="text-base font-bold text-slate-900 md:text-lg">Live lots that could serve this</h2>
            <p className="mt-1 text-sm text-slate-600">Live {labelOf(options?.battery_types, r.battery_type)} lots, nearest to the delivery location first.</p>
            {data.candidates.length === 0 && <p className="mt-3 text-sm text-slate-500" data-testid="requirement-candidates-empty">No live lots of this type right now.</p>}
            <ul className="mt-2 divide-y divide-slate-100">
              {data.candidates.map((c) => (
                <li key={c.listing_id} className="py-3" data-testid={`requirement-lot-${c.lot_id}`}>
                  <p className="truncate text-sm font-bold text-slate-900">{c.title}</p>
                  <p className="text-xs text-slate-600"><Link to={`/admin/listings/${c.listing_id}`} className="font-mono font-semibold text-emerald-700 underline">{c.lot_id}</Link> · {c.supplier_name} · {c.supplier_city} {c.pickup_pincode} · <span className="font-semibold">{c.km} km</span></p>
                  <p className="text-xs font-semibold text-slate-800">{c.available_label ? `Free: ${c.available_label}` : "No quantity in this unit. Needs manual check."}</p>
                </li>
              ))}
            </ul>
          </section>
          <section>
            <h2 className="mb-2 text-base font-bold text-slate-900 md:text-lg">History</h2>
            <History items={data.history} labels={label} />
          </section>
        </div>
        <div className="min-w-0 space-y-6">
          <StatusMover status={r.status} moves={["open", "sourcing", "fulfilled", "closed"].filter((s) => s !== r.status)} labels={label} onMove={move} />
          <BuyerCard b={data.buyer} />
          <InternalNotes entityType="requirement" entityId={r.id} />
        </div>
      </div>
    </div>
  );
}
