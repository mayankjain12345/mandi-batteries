import { Link } from "react-router-dom";
import { ImageOff, Lock, ShieldAlert, Trash2 } from "lucide-react";
import { formatDate, labelOf, quantityText, rupees, useOptions } from "@/lib/api";
import { AuthImage } from "@/components/AuthImage";

const STATUS_CLS = {
  draft: "bg-slate-100 text-slate-700 border-slate-200",
  in_review: "bg-amber-50 text-amber-800 border-amber-200",
  live: "bg-emerald-50 text-emerald-800 border-emerald-200",
  reserved: "bg-sky-50 text-sky-800 border-sky-200",
  sold: "bg-slate-800 text-white border-slate-800",
  rejected: "bg-red-50 text-red-800 border-red-200",
  taken_down: "bg-stone-100 text-stone-700 border-stone-300",
};

export const statusLabel = (options, id) => labelOf(options?.listing_statuses, id);

export const ListingStatusBadge = ({ status, testId = "listing-status-badge" }) => {
  const options = useOptions();
  return (
    <span className={`inline-flex shrink-0 items-center rounded-md border px-2.5 py-1 text-xs font-bold uppercase tracking-wider ${STATUS_CLS[status]}`} data-testid={testId} data-status={status}>
      {statusLabel(options, status)}
    </span>
  );
};

export const ListingRow = ({ listing, to, supplierName }) => {
  const options = useOptions();
  return (
    <Link to={to} className="flex min-h-[88px] items-center gap-3 px-4 py-3 transition-colors hover:bg-emerald-50/50 sm:px-5" data-testid={`listing-row-${listing.id}`}>
      {listing.photo_ids[0]
        ? <AuthImage photoId={listing.photo_ids[0]} className="h-16 w-16 shrink-0 rounded-lg" />
        : <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-400"><ImageOff className="h-5 w-5" /></div>}
      <div className="min-w-0 flex-1">
        <p className="truncate text-base font-bold text-slate-900" data-testid={`listing-row-title-${listing.id}`}>{listing.title || labelOf(options?.battery_types, listing.battery_type) || "Draft, not finished yet"}</p>
        <p className="mt-0.5 truncate font-mono text-xs text-slate-500" data-testid={`listing-row-lot-${listing.id}`}>{listing.lot_id}{listing.is_sample && <span className="ml-2 rounded-md bg-slate-900 px-1.5 py-0.5 font-sans text-[10px] font-bold uppercase tracking-wider text-white">Sample</span>}</p>
        <p className="mt-0.5 truncate text-sm text-slate-500">{[supplierName, quantityText(listing), formatDate(listing.updated_at)].filter(Boolean).join(" · ")}</p>
      </div>
      <ListingStatusBadge status={listing.status} testId={`listing-row-status-${listing.id}`} />
    </Link>
  );
};

const Section = ({ title, children }) => (
  <section className="border-t border-slate-100 px-5 py-5 sm:px-6">
    <h3 className="r9-label">{title}</h3>
    <div className="mt-3">{children}</div>
  </section>
);

export const ListingCardView = ({ listing, showPrivate = true, onRemovePhoto }) => {
  const options = useOptions();
  const p = listing.private?.pickup;
  const price = listing.private?.expected_price;
  return (
    <div className="r9-card overflow-hidden" data-testid="listing-card">
      <div className="px-5 py-5 sm:px-6">
        <p className="font-mono text-sm font-semibold text-emerald-700" data-testid="listing-lot-id">{listing.lot_id}</p>
        <h2 className="mt-1 break-words text-2xl font-bold text-slate-900" data-testid="listing-title">{listing.title || "Draft, not finished yet"}</h2>
      </div>
      <Section title={`Photos (${listing.photo_ids.length})`}>
        {listing.photo_ids.length === 0 ? <p className="text-sm text-slate-500" data-testid="listing-no-photos">No photos yet.</p> : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" data-testid="listing-photos">
            {listing.photo_ids.map((id) => (
              <div key={id} className="relative">
                <AuthImage photoId={id} className="aspect-square w-full rounded-lg" />
                {onRemovePhoto && (
                  <button onClick={() => onRemovePhoto(id)} className="absolute right-1.5 top-1.5 flex h-10 w-10 items-center justify-center rounded-full bg-white/95 text-red-600 shadow" aria-label="Remove photo" data-testid={`remove-photo-${id}`}>
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </Section>
      <Section title="Specifications">
        {listing.specifications.length === 0 ? <p className="text-sm text-slate-500">No details yet.</p> : (
          <table className="w-full text-left text-sm" data-testid="listing-spec-table">
            <tbody className="divide-y divide-slate-100">
              {listing.specifications.map((r, i) => (
                <tr key={`${r.label}-${i}`}>
                  <th className="w-2/5 py-2 pr-3 align-top font-semibold text-slate-600">{r.label}</th>
                  <td className="break-words py-2 text-slate-900">{r.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>
      {listing.recoverable_materials.length > 0 && (
        <Section title="What can be recovered">
          <ul className="space-y-2 text-sm" data-testid="listing-recoverable">
            {listing.recoverable_materials.map((m, i) => (
              <li key={`${m.material}-${i}`}><span className="font-semibold text-slate-900">{m.material}</span>{m.note && <span className="text-slate-600">: {m.note}</span>}</li>
            ))}
          </ul>
        </Section>
      )}
      {listing.suitable_recycler && (
        <Section title="Suitable recycler"><p className="break-words text-sm text-slate-800" data-testid="listing-recycler">{listing.suitable_recycler}</p></Section>
      )}
      {listing.safety_notes.length > 0 && (
        <Section title="Handling and safety">
          <ul className="space-y-2 text-sm text-slate-800" data-testid="listing-safety">
            {listing.safety_notes.map((s, i) => <li key={i} className="flex gap-2"><ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" /><span>{s}</span></li>)}
          </ul>
        </Section>
      )}
      {showPrivate && p && (
        <section className="border-t border-amber-200 bg-amber-50/60 px-5 py-5 sm:px-6" data-testid="listing-private">
          <h3 className="r9-label flex items-center gap-1.5 text-amber-800"><Lock className="h-3.5 w-3.5" /> Private: buyers never see this</h3>
          <dl className="mt-3 space-y-3 text-sm">
            <div>
              <dt className="font-semibold text-slate-600">Pickup location</dt>
              <dd className="break-words text-slate-900" data-testid="listing-pickup">{p.address ? `${p.address}, ${p.city}, ${p.state} ${p.pincode}` : "Not given yet"}{p.same_as_registered && p.address ? " (registered address)" : ""}</dd>
            </div>
            <div>
              <dt className="font-semibold text-slate-600">Expected price</dt>
              <dd className="text-slate-900" data-testid="listing-expected-price">{price ? `${rupees(price.amount)} ${labelOf(options?.expected_price_bases, price.basis)}` : "Not given"}</dd>
            </div>
          </dl>
        </section>
      )}
    </div>
  );
};
