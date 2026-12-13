import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, ImageOff, Loader2, MapPin, ShieldAlert } from "lucide-react";
import { api, errorMessage, formatDate, labelOf, rupees, useOptions } from "@/lib/api";
import { publicPhoto } from "@/components/Stock";
import { ListingStatusBadge } from "@/components/ListingBits";
import { RequestForm } from "@/components/RequestForm";

const H = ({ children }) => <h2 className="r9-label mt-6">{children}</h2>;

export default function BuyerLot() {
  const { lotId } = useParams();
  const options = useOptions();
  const [lot, setLot] = useState(null);
  const [error, setError] = useState("");
  const [photo, setPhoto] = useState(0);
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    api.get(`/buyer/stock/${lotId}`).then((r) => setLot(r.data)).catch((e) => setError(errorMessage(e)));
  }, [lotId]);

  const live = lot?.status === "live";
  const price = lot?.indicative_price;
  return (
    <div data-testid="buyer-lot-page">
      <Link to="/buyer" className="inline-flex min-h-[44px] items-center gap-1 text-sm font-semibold text-slate-600" data-testid="lot-back-link"><ArrowLeft className="h-4 w-4" /> Back to stock</Link>
      {error && <p className="r9-card mt-4 p-6 text-base text-slate-700" data-testid="lot-error">{error}</p>}
      {!lot && !error && <Loader2 className="mx-auto mt-16 h-8 w-8 animate-spin text-emerald-700" />}
      {lot && (
        <div className="mt-2 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="min-w-0">
            {live && lot.photo_ids.length > 0
              ? <img src={publicPhoto(lot.photo_ids[photo], 1200)} alt={lot.title} className="aspect-[4/3] w-full rounded-xl border border-slate-200 bg-slate-100 object-cover" data-testid="lot-main-photo" />
              : <div className="flex aspect-[4/3] w-full items-center justify-center rounded-xl border border-slate-200 bg-slate-100 text-slate-400" data-testid="lot-no-photo"><ImageOff className="h-8 w-8" /></div>}
            {live && lot.photo_ids.length > 1 && (
              <div className="mt-2 flex gap-2 overflow-x-auto">
                {lot.photo_ids.map((id, i) => (
                  <button key={id} onClick={() => setPhoto(i)} className={`shrink-0 overflow-hidden rounded-lg border-2 ${i === photo ? "border-emerald-700" : "border-transparent"}`} data-testid={`lot-thumb-${i}`} aria-label={`Photo ${i + 1}`}>
                    <img src={publicPhoto(id)} alt="" className="h-16 w-16 object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <ListingStatusBadge status={lot.status} testId="lot-status" />
              {lot.is_sample && <span className="rounded-md bg-slate-900 px-2 py-0.5 text-xs font-semibold text-white" data-testid="lot-sample-tag">Sample lot</span>}
              <span className="font-mono text-sm font-semibold text-emerald-700" data-testid="lot-id">{lot.lot_id}</span>
            </div>
            <h1 className="mt-2 break-words text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl" data-testid="lot-title">{lot.title}</h1>
            {lot.is_sample && <p className="mt-2 text-sm text-slate-600" data-testid="lot-sample-note">This is a sample lot that shows how stock looks on R9.</p>}

            {lot.distance_band && (
              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="r9-label">Indicative price</p>
                  <p className="mt-1 text-lg font-bold text-slate-900" data-testid="lot-price">
                    {price ? `${rupees(price.min)} to ${rupees(price.max)} ${labelOf(options?.range_price_bases, price.basis)}` : "Price on request"}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">{price ? "Set by R9. Final price comes in R9's offer." : "R9 will share the price in its offer."}</p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <p className="r9-label">Distance</p>
                  <p className="mt-1 flex items-center gap-1.5 text-lg font-bold text-slate-900" data-testid="lot-distance-band"><MapPin className="h-5 w-5 shrink-0 text-emerald-700" />{labelOf(options?.distance_bands, lot.distance_band)}</p>
                  <p className="mt-0.5 text-xs text-slate-500">From your registered location.</p>
                </div>
              </div>
            )}

            <div className="mt-4 rounded-xl border-2 border-emerald-700 bg-emerald-50 p-4" data-testid="lot-action-box">
              {lot.can_request && !asking && (
                <>
                  <p className="text-base text-slate-800">Want this lot? Tell R9 how much you need. R9 handles the deal; the supplier does not see you.</p>
                  <button onClick={() => setAsking(true)} className="r9-btn r9-btn-primary mt-3 w-full" data-testid="lot-request-button">Request this lot</button>
                </>
              )}
              {lot.can_request && asking && <p className="text-base font-semibold text-slate-900">Fill in the request below.</p>}
              {!lot.can_request && live && <p className="text-base text-slate-800" data-testid="lot-buyer-note">You can request lots, and see price and distance, after the R9 team verifies your account.</p>}
              {!live && <p className="text-base text-slate-800" data-testid="lot-not-live-note">This lot is not open for new requests now. See <Link to="/buyer/requests" className="font-semibold text-emerald-700 underline">My requests</Link> for your request.</p>}
            </div>
            {asking && <RequestForm lotId={lot.lot_id} onCancel={() => setAsking(false)} />}

            <H>Specifications</H>
            <table className="mt-2 w-full text-left text-sm" data-testid="lot-spec-table">
              <tbody className="divide-y divide-slate-200">
                {lot.specifications.map((r, i) => (
                  <tr key={`${r.label}-${i}`}><th className="w-2/5 py-2 pr-3 align-top font-semibold text-slate-600">{r.label}</th><td className="break-words py-2 text-slate-900">{r.value}</td></tr>
                ))}
                {lot.source && <tr><th className="w-2/5 py-2 pr-3 align-top font-semibold text-slate-600">Comes from</th><td className="py-2 text-slate-900" data-testid="lot-source">{lot.source}</td></tr>}
              </tbody>
            </table>
            {lot.recoverable_materials.length > 0 && (
              <>
                <H>What can be recovered</H>
                <ul className="mt-2 space-y-1.5 text-sm" data-testid="lot-recoverable">
                  {lot.recoverable_materials.map((m, i) => <li key={i}><span className="font-semibold text-slate-900">{m.material}</span>{m.note && <span className="text-slate-600">: {m.note}</span>}</li>)}
                </ul>
              </>
            )}
            {lot.suitable_recycler && (<><H>Suitable recycler</H><p className="mt-2 text-sm text-slate-800" data-testid="lot-recycler">{lot.suitable_recycler}</p></>)}
            {lot.safety_notes.length > 0 && (
              <>
                <H>Handling and safety</H>
                <ul className="mt-2 space-y-1.5 text-sm text-slate-800" data-testid="lot-safety">
                  {lot.safety_notes.map((s, i) => <li key={i} className="flex gap-2"><ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" /><span>{s}</span></li>)}
                </ul>
              </>
            )}
            {lot.history.length > 0 && (
              <>
                <H>Lot history</H>
                <ol className="mt-2 space-y-3" data-testid="lot-history">
                  {lot.history.map((h, i) => (
                    <li key={i} className="border-l-2 border-emerald-200 pl-3"><p className="text-sm font-semibold text-slate-900">{h.label}</p><p className="text-xs text-slate-500">{formatDate(h.at)}</p></li>
                  ))}
                </ol>
              </>
            )}
            <p className="mt-6 text-xs text-slate-500">Supplier name and exact location stay with R9.</p>
          </div>
        </div>
      )}
    </div>
  );
}
