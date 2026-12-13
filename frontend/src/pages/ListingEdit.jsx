import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import { ListingForm } from "@/components/ListingForm";
import { PhotoManager } from "@/components/PhotoManager";
import { ListingStatusBadge } from "@/components/ListingBits";

export default function ListingEdit() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [listing, setListing] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api.get(`/supplier/listings/${id}`).then((r) => setListing(r.data.listing)).catch((e) => setError(errorMessage(e)));
  }, [id]);

  if (error) return <p className="text-red-600" data-testid="listing-edit-error">{error}</p>;
  if (!listing) return <Loader2 className="mx-auto mt-20 h-8 w-8 animate-spin text-emerald-700" />;

  const canSubmit = ["draft", "rejected", "taken_down"].includes(listing.status);
  const editable = canSubmit || ["in_review", "live"].includes(listing.status);
  const save = async (payload) => {
    await api.put(`/supplier/listings/${id}`, payload);
    toast.success(listing.status === "live" ? "Saved. The listing has gone back to R9 for review." : "Saved.");
    navigate(`/supplier/listings/${id}`);
  };
  const submit = async (payload) => {
    await api.put(`/supplier/listings/${id}`, payload);
    await api.post(`/supplier/listings/${id}/submit`);
    toast.success("Sent to the R9 team for review.");
    navigate(`/supplier/listings/${id}`);
  };
  const actions = canSubmit
    ? [{ id: "submit", label: "Submit for review", primary: true, run: submit }, { id: "save", label: listing.status === "draft" ? "Save draft" : "Save only", run: save }]
    : [{ id: "save", label: "Save changes", primary: true, run: save }];

  return (
    <div className="mx-auto max-w-2xl" data-testid="listing-edit-page">
      <Link to={`/supplier/listings/${id}`} className="inline-flex min-h-[44px] items-center gap-1 text-sm font-semibold text-slate-600 hover:text-slate-900" data-testid="listing-edit-back-link"><ArrowLeft className="h-4 w-4" /> Back to listing</Link>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-extrabold tracking-tight text-[#132A1C]">{canSubmit ? "Review your listing" : "Edit listing"}</h1>
        <ListingStatusBadge status={listing.status} />
      </div>
      <p className="mt-1 font-mono text-sm font-semibold text-emerald-700" data-testid="listing-edit-lot-id">{listing.lot_id}</p>
      {!editable ? (
        <p className="r9-card mt-6 p-5 text-base text-slate-600" data-testid="listing-edit-locked">This listing cannot be edited now.</p>
      ) : (
        <>
          <section className="r9-card mt-6 p-5 sm:p-6">
            <h2 className="mb-3 text-base font-bold text-slate-900 md:text-lg">Photos</h2>
            {listing.status === "live"
              ? <p className="text-sm text-slate-600" data-testid="listing-photos-locked">Photos can be changed after you save and the listing is back in review.</p>
              : <PhotoManager listingId={id} photoIds={listing.photo_ids} onChange={(ids) => setListing((l) => ({ ...l, photo_ids: ids }))} />}
          </section>
          <div className="r9-card mt-6 p-5 sm:p-6">
            <ListingForm listing={listing} actions={actions}
              notice={listing.status === "live" && <p className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900" data-testid="listing-live-edit-notice">Saving sends this listing back to R9 for review. It will not be live until it is approved again.</p>} />
          </div>
        </>
      )}
    </div>
  );
}
