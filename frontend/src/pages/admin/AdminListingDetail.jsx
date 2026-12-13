import { useEffect, useState } from "react";
import { InternalNotes } from "@/components/InternalNotes";
import { AllocationList } from "@/components/OrgActivity";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Loader2, Pencil } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage, labelOf, rupees, useOptions, quantityText } from "@/lib/api";
import { ListingCardView, ListingStatusBadge } from "@/components/ListingBits";
import { ListingForm } from "@/components/ListingForm";
import { ListingHistory } from "@/components/ListingHistory";
import { StatusBadge } from "@/components/StatusBadge";

const ACTIONS = {
  in_review: [{ id: "approve", label: "Approve (goes live)", primary: true }, { id: "reject", label: "Reject", danger: true, reason: true }],
  live: [{ id: "reserve", label: "Mark reserved" }, { id: "sold", label: "Mark sold" }, { id: "take_down", label: "Take down", danger: true, reason: true }],
  reserved: [{ id: "relist", label: "Back to live" }, { id: "sold", label: "Mark sold" }, { id: "take_down", label: "Take down", danger: true, reason: true }],
  sold: [{ id: "relist", label: "Back to live" }],
  taken_down: [{ id: "relist", label: "Back to live" }],
  rejected: [],
  draft: [],
};

export default function AdminListingDetail() {
  const { id } = useParams();
  const options = useOptions();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState("");
  const [pending, setPending] = useState(null);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [actionError, setActionError] = useState("");
  const [photoToRemove, setPhotoToRemove] = useState("");
  const [allocations, setAllocations] = useState([]);
  useEffect(() => {
    api.get(`/admin/listings/${id}/allocations`).then((r) => setAllocations(r.data)).catch(() => setAllocations([]));
  }, [id]);
  const toggleSource = async (hidden) => {
    try {
      const r = await api.post(`/admin/listings/${id}/source`, { hidden });
      setData((d) => ({ ...d, listing: r.data }));
      toast.success(hidden ? "Source is now hidden from buyers." : "Buyers can see the generic source again.");
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  useEffect(() => {
    api.get(`/admin/listings/${id}`).then((r) => setData(r.data)).catch((e) => setError(errorMessage(e)));
  }, [id]);

  if (error) return <p className="text-red-600" data-testid="admin-listing-error">{error}</p>;
  if (!data) return <Loader2 className="mx-auto mt-20 h-8 w-8 animate-spin text-emerald-700" />;
  const l = data.listing;
  const range = l.indicative_price;

  const doAction = async (a) => {
    setActionError("");
    if (a.reason && reason.trim().length < 3) {
      setActionError("Please write a reason. The supplier will see it.");
      return;
    }
    setBusy(a.id);
    try {
      const r = await api.post(`/admin/listings/${id}/status`, { action: a.id, reason: a.reason ? reason.trim() : null, internal_note: note.trim() || null });
      setData(r.data);
      setPending(null);
      setReason("");
      setNote("");
      toast.success("Status changed.");
    } catch (e) {
      setActionError(errorMessage(e));
    } finally {
      setBusy("");
    }
  };

  const save = async (payload) => {
    const r = await api.put(`/admin/listings/${id}`, payload);
    setData(r.data);
    setEditing(false);
    toast.success("Listing saved.");
  };

  const removePhoto = async () => {
    setBusy("photo");
    try {
      const r = await api.delete(`/admin/listings/${id}/photos/${photoToRemove}`);
      setData(r.data);
      toast.success("Photo removed.");
    } catch (e) {
      toast.error(errorMessage(e), { duration: 8000 });
    } finally {
      setBusy("");
      setPhotoToRemove("");
    }
  };

  return (
    <div data-testid="admin-listing-detail-page">
      <Link to="/admin/listings" className="inline-flex min-h-[44px] items-center gap-1 text-sm font-semibold text-slate-600 hover:text-slate-900" data-testid="admin-listing-back-link"><ArrowLeft className="h-4 w-4" /> Back to listings</Link>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="font-mono text-2xl font-extrabold tracking-tight text-[#132A1C] sm:text-3xl" data-testid="admin-listing-lot-id">{l.lot_id}</h1>
        <ListingStatusBadge status={l.status} testId="admin-listing-status" />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          {editing ? (
            <div className="r9-card p-5 sm:p-6"><ListingForm listing={l} admin actions={[{ id: "save", label: "Save changes", primary: true, run: save }]} onCancel={() => setEditing(false)} /></div>
          ) : (
            <>
              <ListingCardView listing={l} onRemovePhoto={setPhotoToRemove} />
              {photoToRemove && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-4" data-testid="admin-photo-remove-panel">
                  <p className="text-sm font-semibold text-slate-900">Remove this photo from the listing? The supplier will no longer see it either.</p>
                  <div className="mt-3 flex gap-2">
                    <button disabled={!!busy} onClick={removePhoto} className="r9-btn r9-btn-danger" data-testid="admin-photo-remove-confirm">{busy === "photo" && <Loader2 className="h-5 w-5 animate-spin" />} Remove photo</button>
                    <button disabled={!!busy} onClick={() => setPhotoToRemove("")} className="r9-btn r9-btn-outline" data-testid="admin-photo-remove-cancel">Cancel</button>
                  </div>
                </div>
              )}
              <button onClick={() => setEditing(true)} className="r9-btn r9-btn-outline w-full sm:w-auto" data-testid="admin-listing-edit-button"><Pencil className="h-4 w-4" /> Edit listing and price range</button>
            </>
          )}
          <section className="r9-card p-5 sm:p-6" data-testid="admin-listing-allocations">
            <h2 className="text-base font-bold text-slate-900 md:text-lg">Allocations to buyer requests</h2>
            <p className="mt-1 text-sm text-slate-700" data-testid="admin-listing-remaining">Still free: {quantityText({ ...l, quantity_units: l.remaining_units, quantity_weight: l.remaining_weight }) || "nothing"}</p>
            {allocations.length === 0 ? <p className="mt-2 text-sm text-slate-500" data-testid="admin-listing-allocations-empty">This lot has not been allocated to any request.</p> : <AllocationList items={allocations} />}
          </section>
          <section className="r9-card p-5 sm:p-6">
            <h2 className="mb-4 text-base font-bold text-slate-900 md:text-lg">Status history</h2>
            <ListingHistory items={data.history} admin />
          </section>
        </div>

        <div className="min-w-0 space-y-6">
          <section className="r9-card p-5 sm:p-6" data-testid="admin-listing-supplier">
            <h2 className="text-base font-bold text-slate-900 md:text-lg">Supplier</h2>
            {l.supplier ? (
              <>
                <Link to={`/admin/organisations/${l.supplier.id}`} className="mt-2 block break-words text-lg font-bold text-emerald-700 underline" data-testid="admin-listing-supplier-link">{l.supplier.name}</Link>
                <p className="mt-1 text-sm text-slate-600">{labelOf(options?.supplier_types, l.supplier.org_type)} · {l.supplier.city}</p>
                <div className="mt-2"><StatusBadge status={l.supplier.status} testId="admin-listing-supplier-status" /></div>
                {l.supplier.status !== "verified" && <p className="mt-3 text-sm font-medium text-amber-800" data-testid="admin-listing-unverified-note">{["live", "reserved"].includes(l.status) ? "This supplier is not verified now, so this listing is hidden from buyers until the supplier is verified again." : "This supplier is not verified, so this listing cannot go live yet."}</p>}
              </>
            ) : <p className="mt-2 text-sm text-slate-500">Supplier record not found.</p>}
          </section>

          <section className="r9-card p-5 sm:p-6">
            <h2 className="text-base font-bold text-slate-900 md:text-lg">Indicative price range</h2>
            <p className="mt-2 text-base text-slate-900" data-testid="admin-listing-range">{range ? `${rupees(range.min)} to ${rupees(range.max)} ${labelOf(options?.range_price_bases, range.basis)}` : "Not set yet"}</p>
            <p className="mt-1 text-sm text-slate-500">Verified buyers see this on the lot page. Without it they see "Price on request". Set it with Edit listing.</p>
          </section>

          <section className="r9-card p-5 sm:p-6" data-testid="admin-listing-source">
            <h2 className="text-base font-bold text-slate-900 md:text-lg">Source shown to buyers</h2>
            <p className="mt-1 text-sm text-slate-600">Buyers see only a generic word (Scrap trade or Collection network). OEM lots never show a source.</p>
            <label className="mt-3 flex min-h-[44px] items-center gap-2 text-sm font-semibold text-slate-800">
              <input type="checkbox" className="h-5 w-5 accent-emerald-700" checked={!!l.hide_source} onChange={(e) => toggleSource(e.target.checked)} data-testid="admin-listing-hide-source" />
              Hide source on this lot
            </label>
          </section>

          <InternalNotes entityType="listing" entityId={l.id} />

          <section className="r9-card p-5 sm:p-6" data-testid="admin-listing-actions">
            <h2 className="text-base font-bold text-slate-900 md:text-lg">Actions</h2>
            {["rejected", "taken_down"].includes(l.status) && l.rejection_reason && <p className="mt-3 whitespace-pre-wrap break-words rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900" data-testid="admin-listing-reason">Reason given: {l.rejection_reason}</p>}
            {ACTIONS[l.status].length === 0 && <p className="mt-3 text-sm text-slate-500" data-testid="admin-listing-no-actions">{l.status === "draft" ? "The supplier has not submitted this draft." : "Waiting for the supplier to fix and resubmit."}</p>}
            {!pending && (
              <div className="mt-4 space-y-3">
                {ACTIONS[l.status].map((a) => (
                  <button key={a.id} disabled={!!busy} onClick={() => { setPending(a); setActionError(""); }} className={`r9-btn w-full ${a.primary ? "r9-btn-primary" : a.danger ? "r9-btn-outline text-red-700" : "r9-btn-outline"}`} data-testid={`admin-listing-action-${a.id}`}>{a.label}</button>
                ))}
              </div>
            )}
            {pending && (
              <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4" data-testid="admin-listing-action-panel">
                <p className="text-sm font-bold text-slate-900">{pending.label}</p>
                {pending.reason && (
                  <>
                    <label htmlFor="action-reason" className="mt-3 block text-sm font-semibold text-slate-800">Reason (the supplier will see this)</label>
                    <textarea id="action-reason" rows={3} className="r9-input mt-1 py-3" value={reason} onChange={(e) => setReason(e.target.value)} data-testid="admin-listing-reason-input" />
                  </>
                )}
                <label htmlFor="action-note" className="mt-3 block text-sm font-semibold text-slate-800">Internal note (optional, R9 team only)</label>
                <textarea id="action-note" rows={2} className="r9-input mt-1 py-3" value={note} onChange={(e) => setNote(e.target.value)} data-testid="admin-listing-note-input" />
                {actionError && <p className="mt-2 text-sm font-medium text-red-600" data-testid="admin-listing-action-error">{actionError}</p>}
                <div className="mt-3 flex gap-2">
                  <button disabled={!!busy} onClick={() => doAction(pending)} className={`r9-btn flex-1 ${pending.danger ? "r9-btn-danger" : "r9-btn-primary"}`} data-testid="admin-listing-action-confirm">{busy && <Loader2 className="h-5 w-5 animate-spin" />} Confirm</button>
                  <button disabled={!!busy} onClick={() => { setPending(null); setActionError(""); }} className="r9-btn r9-btn-outline" data-testid="admin-listing-action-cancel">Cancel</button>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
