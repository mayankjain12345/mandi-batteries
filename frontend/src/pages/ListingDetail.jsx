import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Loader2, MessageCircle, Pencil, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage, quantityText } from "@/lib/api";
import { ListingCardView, ListingStatusBadge } from "@/components/ListingBits";
import { ListingHistory } from "@/components/ListingHistory";

const INFO = {
  draft: "This is a draft. Only you can see it. Finish it and submit it for review.",
  in_review: "The R9 team is checking this listing. It goes live once it is approved and your account is verified.",
  live: "This listing is live.",
  reserved: "R9 has reserved this lot for a buyer.",
  sold: "This lot is sold.",
  rejected: "The R9 team did not approve this listing. Fix it and send it again.",
  taken_down: "This listing is taken down. Buyers cannot see it.",
};

export default function ListingDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [confirm, setConfirm] = useState("");

  useEffect(() => {
    api.get(`/supplier/listings/${id}`).then((r) => setData(r.data)).catch((e) => setError(errorMessage(e)));
  }, [id]);

  if (error) return <p className="text-red-600" data-testid="listing-detail-error">{error}</p>;
  if (!data) return <Loader2 className="mx-auto mt-20 h-8 w-8 animate-spin text-emerald-700" />;
  const l = data.listing;

  const act = async (name, fn, done) => {
    setBusy(name);
    try {
      await fn();
      toast.success(done);
      if (name === "delete") navigate("/supplier/listings", { replace: true });
      else setData((await api.get(`/supplier/listings/${id}`)).data);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy("");
      setConfirm("");
    }
  };

  return (
    <div className="mx-auto max-w-2xl" data-testid="listing-detail-page">
      <Link to="/supplier/listings" className="inline-flex min-h-[44px] items-center gap-1 text-sm font-semibold text-slate-600 hover:text-slate-900" data-testid="listing-back-link"><ArrowLeft className="h-4 w-4" /> My listings</Link>
      <div className="mt-2 rounded-xl border border-[#E2E8DF] bg-white p-5" data-testid="listing-status-panel">
        <ListingStatusBadge status={l.status} testId="listing-detail-status" />
        <p className="mt-3 text-base text-slate-700">{INFO[l.status]}</p>
        {["rejected", "taken_down"].includes(l.status) && l.rejection_reason && (
          <div className="mt-3 rounded-lg border border-red-200 bg-red-50 p-4" data-testid="listing-rejection-box">
            <p className="r9-label text-red-700">Reason from R9</p>
            <p className="mt-1 whitespace-pre-wrap break-words text-base text-slate-900" data-testid="listing-rejection-reason">{l.rejection_reason}</p>
          </div>
        )}
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          {l.status === "draft" && <Link to={`/supplier/listings/${id}/chat`} className="r9-btn r9-btn-primary" data-testid="listing-continue-chat-button"><MessageCircle className="h-5 w-5" /> Continue with assistant</Link>}
          {["draft", "rejected", "taken_down"].includes(l.status) && <Link to={`/supplier/listings/${id}/edit`} className={`r9-btn ${l.status === "draft" ? "r9-btn-outline" : "r9-btn-primary"}`} data-testid="listing-edit-button"><Pencil className="h-4 w-4" /> {l.status === "draft" ? "Review and submit" : "Edit and resubmit"}</Link>}
          {["in_review", "live"].includes(l.status) && <Link to={`/supplier/listings/${id}/edit`} className="r9-btn r9-btn-outline" data-testid="listing-edit-button"><Pencil className="h-4 w-4" /> Edit</Link>}
          {l.status === "live" && <button onClick={() => setConfirm("take-down")} className="r9-btn r9-btn-outline text-red-700" data-testid="listing-take-down-button">No longer available</button>}
          {l.status === "draft" && <button onClick={() => setConfirm("delete")} className="r9-btn r9-btn-outline text-red-700" data-testid="listing-delete-button"><Trash2 className="h-4 w-4" /> Delete draft</button>}
        </div>
        {l.status === "live" && <p className="mt-3 text-sm text-slate-500">Editing a live listing sends it back to R9 for review.</p>}
        {confirm && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-4" data-testid="listing-confirm-panel">
            <p className="text-sm font-semibold text-slate-900">{confirm === "delete" ? "Delete this draft? This cannot be undone." : "Mark this lot as no longer available? It will be taken down."}</p>
            <div className="mt-3 flex gap-2">
              <button disabled={!!busy} onClick={() => (confirm === "delete"
                ? act("delete", () => api.delete(`/supplier/listings/${id}`), "Draft deleted.")
                : act("take-down", () => api.post(`/supplier/listings/${id}/take-down`), "Listing taken down."))} className="r9-btn r9-btn-danger flex-1" data-testid="listing-confirm-yes-button">
                {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="hidden" />} Yes
              </button>
              <button disabled={!!busy} onClick={() => setConfirm("")} className="r9-btn r9-btn-outline" data-testid="listing-confirm-no-button">Cancel</button>
            </div>
          </div>
        )}
      </div>
      {["live", "reserved"].includes(l.status) && (l.remaining_units !== l.quantity_units || l.remaining_weight !== l.quantity_weight) && (
        <p className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-base text-slate-900" data-testid="listing-remaining">
          <span className="font-bold">Still available: </span>{quantityText({ ...l, quantity_units: l.remaining_units, quantity_weight: l.remaining_weight }) || "Nothing. The whole lot is reserved through R9."}
        </p>
      )}
      <div className="mt-6"><ListingCardView listing={l} /></div>
      <section className="r9-card mt-6 p-5 sm:p-6">
        <h2 className="mb-4 text-base font-bold text-slate-900 md:text-lg">Status history</h2>
        <ListingHistory items={data.history} />
      </section>
    </div>
  );
}
