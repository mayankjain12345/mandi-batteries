import { useEffect, useState } from "react";
import { OrgActivity } from "@/components/OrgActivity";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, CheckCircle2, Loader2, Lock, XCircle } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage, formatDate } from "@/lib/api";
import { OrgDetails } from "@/components/OrgDetails";
import { CheckPill, StatusBadge } from "@/components/StatusBadge";
import { ListingRow } from "@/components/ListingBits";

const SupplierListings = ({ orgId }) => {
  const [data, setData] = useState(null);
  useEffect(() => {
    api.get("/admin/listings", { params: { org_id: orgId, limit: 50 } }).then((r) => setData(r.data)).catch(() => setData({ items: [], total: 0 }));
  }, [orgId]);
  return (
    <section className="r9-card overflow-hidden" data-testid="org-listings-section">
      <div className="flex items-center justify-between px-5 py-4 sm:px-6">
        <h2 className="text-base font-bold text-slate-900 md:text-lg">Listings {data ? `(${data.total})` : ""}</h2>
        <Link to={`/admin/listings?view=all&org_id=${orgId}`} className="text-sm font-semibold text-emerald-700 underline" data-testid="org-listings-all-link">Open in listings</Link>
      </div>
      {data && data.items.length === 0 && <p className="px-5 pb-5 text-sm text-slate-500 sm:px-6" data-testid="org-listings-empty">No submitted listings yet.</p>}
      {data && data.items.length > 0 && <ul className="divide-y divide-slate-100 border-t border-slate-100">{data.items.map((l) => <li key={l.id}><ListingRow listing={l} to={`/admin/listings/${l.id}`} /></li>)}</ul>}
    </section>
  );
};

export default function AdminOrgDetail() {
  const { id } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState("");
  const [note, setNote] = useState("");

  useEffect(() => {
    api.get(`/admin/organisations/${id}`).then((r) => setData(r.data)).catch((e) => setError(errorMessage(e)));
  }, [id]);

  if (error) return <p className="text-red-600" data-testid="admin-detail-error">{error}</p>;
  if (!data) return <Loader2 className="mx-auto mt-20 h-8 w-8 animate-spin text-emerald-700" />;
  const org = data.organisation;

  const act = async (action, body) => {
    setBusy(action);
    try {
      const r = await api.post(`/admin/organisations/${id}/${action}`, body);
      setData(r.data);
      setRejecting(false);
      setReason("");
      toast.success(action === "verify" ? "Marked as verified." : "Marked as rejected.");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy("");
    }
  };

  const reject = () => {
    if (reason.trim().length < 3) {
      setReasonError("Please write a reason. The user will see it.");
      return;
    }
    setReasonError("");
    act("reject", { reason: reason.trim() });
  };

  const addNote = async (e) => {
    e.preventDefault();
    if (!note.trim()) return;
    setBusy("note");
    try {
      const r = await api.post(`/admin/organisations/${id}/notes`, { text: note.trim() });
      setData((d) => ({ ...d, notes: [r.data, ...d.notes] }));
      setNote("");
      toast.success("Note added.");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy("");
    }
  };

  return (
    <div data-testid="admin-org-detail-page">
      <Link to={org.kind === "supplier" ? "/admin/suppliers" : "/admin/buyers"} className="inline-flex items-center gap-1 text-sm font-semibold text-slate-600 hover:text-slate-900" data-testid="admin-detail-back-link">
        <ArrowLeft className="h-4 w-4" /> Back to {org.kind}s
      </Link>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-extrabold tracking-tight text-[#132A1C] sm:text-4xl" data-testid="admin-detail-name">{org.name}</h1>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-bold uppercase tracking-wider text-slate-700" data-testid="admin-detail-kind">{org.kind}</span>
        <StatusBadge status={org.status} testId="admin-detail-status" />
      </div>

      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="min-w-0 space-y-6 lg:col-span-2">
          <section className="r9-card p-5 sm:p-6">
            <h2 className="text-base font-bold text-slate-900 md:text-lg">Automatic format checks</h2>
            <p className="mt-1 text-sm text-slate-500">These only check the format. Please confirm GST and PAN yourself before verifying.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <CheckPill ok={org.checks.gstin_format_ok} label="GST format" testId="check-gstin-format" />
              <CheckPill ok={org.checks.pan_format_ok} label="PAN format" testId="check-pan-format" />
              <CheckPill ok={org.checks.pan_matches_gstin} label="PAN inside GST matches" testId="check-pan-match" />
            </div>
            <p className="mt-3 text-xs text-slate-400">Checked {formatDate(org.checks.checked_at)}</p>
          </section>

          <section className="r9-card p-5 sm:p-6">
            <h2 className="mb-2 text-base font-bold text-slate-900 md:text-lg">Details</h2>
            <OrgDetails org={org} admin />
          </section>

          {org.kind === "supplier" && <SupplierListings orgId={org.id} />}
          <OrgActivity org={org} />

          <section className="r9-card p-5 sm:p-6">
            <h2 className="text-base font-bold text-slate-900 md:text-lg">Verification history</h2>
            <ol className="mt-4 space-y-4" data-testid="history-list">
              {data.history.map((h) => (
                <li key={h.id} className="border-l-2 border-emerald-200 pl-4" data-testid={`history-item-${h.id}`}>
                  <p className="text-base font-semibold capitalize text-slate-900">{h.from_status ? `${h.from_status} → ${h.to_status}` : h.to_status}</p>
                  {h.reason && <p className="mt-0.5 whitespace-pre-wrap break-words text-sm text-slate-700">{h.reason}</p>}
                  <p className="mt-0.5 text-xs text-slate-500">{h.actor_email} ({h.actor_role}) · {formatDate(h.at)}</p>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <div className="min-w-0 space-y-6">
          <section className="r9-card p-5 sm:p-6">
            <h2 className="text-base font-bold text-slate-900 md:text-lg">Decision</h2>
            {org.status === "rejected" && (
              <p className="mt-3 whitespace-pre-wrap break-words rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900" data-testid="admin-detail-rejection-reason">Rejected: {org.rejection_reason}</p>
            )}
            <div className="mt-4 space-y-3">
              {org.status !== "verified" && (
                <button disabled={!!busy} onClick={() => act("verify")} className="r9-btn r9-btn-primary w-full" data-testid="admin-verify-button">
                  {busy === "verify" ? <Loader2 className="h-5 w-5 animate-spin" /> : <CheckCircle2 className="h-5 w-5" />} Mark as verified
                </button>
              )}
              {org.status !== "rejected" && !rejecting && (
                <button disabled={!!busy} onClick={() => setRejecting(true)} className="r9-btn r9-btn-outline w-full text-red-700" data-testid="admin-reject-button">
                  <XCircle className="h-5 w-5" /> Reject
                </button>
              )}
              {rejecting && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-4" data-testid="reject-panel">
                  <label htmlFor="reject-reason" className="block text-sm font-semibold text-slate-900">Reason for rejecting (the user will see this)</label>
                  <textarea id="reject-reason" rows={3} className="r9-input mt-2 py-3" value={reason} onChange={(e) => setReason(e.target.value)} data-testid="reject-reason-input" />
                  {reasonError && <p className="mt-1.5 text-sm font-medium text-red-600" data-testid="reject-reason-error">{reasonError}</p>}
                  <div className="mt-3 flex gap-2">
                    <button disabled={!!busy} onClick={reject} className="r9-btn r9-btn-danger flex-1" data-testid="reject-confirm-button">
                      {busy === "reject" && <Loader2 className="h-5 w-5 animate-spin" />} Reject
                    </button>
                    <button disabled={!!busy} onClick={() => { setRejecting(false); setReasonError(""); }} className="r9-btn r9-btn-outline" data-testid="reject-cancel-button">Cancel</button>
                  </div>
                </div>
              )}
            </div>
          </section>

          <section className="r9-card p-5 sm:p-6" data-testid="internal-notes">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900 md:text-lg"><Lock className="h-4 w-4" /> Internal notes</h2>
            <p className="mt-1 text-sm text-slate-500">Only the R9 team can see these.</p>
            <form onSubmit={addNote} className="mt-4">
              <textarea rows={3} className="r9-input py-3" placeholder="Write a note" value={note} onChange={(e) => setNote(e.target.value)} data-testid="internal-note-input" aria-label="Internal note" />
              <button type="submit" disabled={busy === "note" || !note.trim()} className="r9-btn r9-btn-dark mt-2 w-full" data-testid="internal-note-submit-button">
                {busy === "note" && <Loader2 className="h-5 w-5 animate-spin" />} Add note
              </button>
            </form>
            <ul className="mt-5 space-y-4" data-testid="internal-notes-list">
              {data.notes.length === 0 && <li className="text-sm text-slate-500" data-testid="internal-notes-empty">No notes yet.</li>}
              {data.notes.map((n) => (
                <li key={n.id} className="rounded-lg bg-slate-50 p-3" data-testid={`internal-note-${n.id}`}>
                  <p className="whitespace-pre-wrap break-words text-sm text-slate-900">{n.text}</p>
                  <p className="mt-1 text-xs text-slate-500">{n.author_email} · {formatDate(n.created_at)}</p>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
