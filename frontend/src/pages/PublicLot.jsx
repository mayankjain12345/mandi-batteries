import { useEffect, useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { ArrowLeft, Loader2, ShieldAlert } from "lucide-react";
import { api, errorMessage, labelOf, useOptions } from "@/lib/api";
import { homeFor, useAuth } from "@/lib/auth";
import { Logo } from "@/components/Shell";
import { publicPhoto } from "@/components/Stock";

export default function PublicLot() {
  const { lotId } = useParams();
  const { user } = useAuth();
  const options = useOptions();
  const [lot, setLot] = useState(null);
  const [error, setError] = useState("");
  const [photo, setPhoto] = useState(0);

  useEffect(() => {
    api.get(`/public/stock/${lotId}`).then((r) => setLot(r.data)).catch((e) => setError(errorMessage(e)));
  }, [lotId]);

  if (user?.role === "buyer" && user.has_organisation) return <Navigate to={`/buyer/stock/${lotId}`} replace />;
  const back = "/";
  return (
    <div className="min-h-screen" data-testid="public-lot-page">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Logo to={back} />
          {!user && <Link to="/signin" className="r9-btn r9-btn-outline min-h-[44px] px-4 text-sm" data-testid="lot-signin-button">Sign in</Link>}
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
        <Link to={back} className="inline-flex min-h-[44px] items-center gap-1 text-sm font-semibold text-slate-600" data-testid="lot-back-link"><ArrowLeft className="h-4 w-4" /> Back to stock</Link>
        {error && <p className="r9-card mt-4 p-6 text-base text-slate-700" data-testid="lot-error">{error}</p>}
        {!lot && !error && <Loader2 className="mx-auto mt-16 h-8 w-8 animate-spin text-emerald-700" />}
        {lot && (
          <div className="mt-2 grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="min-w-0">
              {lot.photo_ids.length > 0 && <img src={publicPhoto(lot.photo_ids[photo], 1200)} alt={lot.title} className="aspect-[4/3] w-full rounded-xl border border-slate-200 bg-slate-100 object-cover" data-testid="lot-main-photo" />}
              {lot.photo_ids.length > 1 && (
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
                <span className="rounded-md border border-green-300 bg-green-100 px-2 py-0.5 text-xs font-bold uppercase tracking-wider text-green-800">Live</span>
                {lot.is_sample && <span className="rounded-md bg-slate-900 px-2 py-0.5 text-xs font-semibold text-white" data-testid="lot-sample-tag">Sample lot</span>}
                <span className="font-mono text-sm font-semibold text-emerald-700" data-testid="lot-id">{lot.lot_id}</span>
              </div>
              <h1 className="mt-2 break-words text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl" data-testid="lot-title">{lot.title}</h1>
              {lot.is_sample && <p className="mt-2 text-sm text-slate-600" data-testid="lot-sample-note">This is a sample lot that shows how stock looks on R9. It is not real stock for sale.</p>}

              <div className="mt-5 rounded-xl border-2 border-emerald-700 bg-emerald-50 p-4" data-testid="lot-action-box">
                {!user && (
                  <>
                    <p className="text-base font-semibold text-slate-900">Want this lot?</p>
                    <p className="mt-1 text-sm text-slate-700">Register as a buyer. The R9 team checks your business, then you can ask R9 for lots. The supplier's details stay with R9.</p>
                    <Link to="/signin?intent=buyer" className="r9-btn r9-btn-primary mt-3 w-full" data-testid="lot-register-buyer-button">Register as a buyer to request this lot</Link>
                  </>
                )}
                {user?.role === "buyer" && <p className="text-base text-slate-800" data-testid="lot-buyer-note">Requesting lots opens after your account is verified. The R9 team will tell you when you can send requests.</p>}
                {user && user.role !== "buyer" && <p className="text-base text-slate-800" data-testid="lot-viewer-note">This is the view buyers get. Supplier details and prices are not shown here.</p>}
              </div>

              <h2 className="r9-label mt-6">Specifications</h2>
              <table className="mt-2 w-full text-left text-sm" data-testid="lot-spec-table">
                <tbody className="divide-y divide-slate-200">
                  {lot.specifications.map((r, i) => (
                    <tr key={`${r.label}-${i}`}><th className="w-2/5 py-2 pr-3 align-top font-semibold text-slate-600">{r.label}</th><td className="break-words py-2 text-slate-900">{r.value}</td></tr>
                  ))}
                </tbody>
              </table>
              {lot.recoverable_materials.length > 0 && (
                <>
                  <h2 className="r9-label mt-6">What can be recovered</h2>
                  <ul className="mt-2 space-y-1.5 text-sm" data-testid="lot-recoverable">
                    {lot.recoverable_materials.map((m, i) => <li key={i}><span className="font-semibold text-slate-900">{m.material}</span>{m.note && <span className="text-slate-600">: {m.note}</span>}</li>)}
                  </ul>
                </>
              )}
              {lot.suitable_recycler && (<><h2 className="r9-label mt-6">Suitable recycler</h2><p className="mt-2 text-sm text-slate-800" data-testid="lot-recycler">{lot.suitable_recycler}</p></>)}
              {lot.safety_notes.length > 0 && (
                <>
                  <h2 className="r9-label mt-6">Handling and safety</h2>
                  <ul className="mt-2 space-y-1.5 text-sm text-slate-800" data-testid="lot-safety">
                    {lot.safety_notes.map((s, i) => <li key={i} className="flex gap-2"><ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" /><span>{s}</span></li>)}
                  </ul>
                </>
              )}
              <p className="mt-6 text-xs text-slate-500">{labelOf(options?.battery_types, lot.battery_type)}. Supplier name, location and price are not shown on this page.</p>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
