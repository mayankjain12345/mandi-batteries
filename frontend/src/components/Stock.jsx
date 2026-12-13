import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ImageOff, Loader2 } from "lucide-react";
import { API, api, labelOf, quantityText, useOptions } from "@/lib/api";

export const publicPhoto = (id, w = 480) => `${API}/public/photos/${id}?w=${w}`;

// Fixed site-wide label. Never derived from a listing's own location.
export const REGION_LABEL = "Delhi NCR";

export const StockCard = ({ lot, to }) => {
  const options = useOptions();
  return (
    <Link to={to || `/stock/${lot.lot_id}`} className="r9-lift flex h-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-white hover:border-slate-400" data-testid={`stock-card-${lot.lot_id}`}>
      <div className="relative">
        {lot.photo_id
          ? <img src={publicPhoto(lot.photo_id)} alt={lot.title} loading="lazy" width="480" height="360" className="aspect-[4/3] w-full bg-slate-100 object-cover" />
          : <div className="flex aspect-[4/3] w-full items-center justify-center bg-slate-100 text-slate-400"><ImageOff className="h-6 w-6" /></div>}
        <span className="absolute left-2 top-2 rounded-md border border-green-300 bg-green-100 px-2 py-0.5 text-xs font-bold uppercase tracking-wider text-green-800">Live</span>
        {lot.is_sample && <span className="absolute right-2 top-2 rounded-md bg-slate-900/80 px-2 py-0.5 text-xs font-semibold text-white" data-testid={`stock-card-sample-${lot.lot_id}`}>Sample lot</span>}
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-4">
        <p className="line-clamp-2 text-base font-bold leading-snug text-slate-900" data-testid={`stock-card-title-${lot.lot_id}`}>{lot.title}</p>
        <p className="text-sm text-slate-600">{[labelOf(options?.battery_types, lot.battery_type), lot.brand].filter(Boolean).join(" · ")}</p>
        <p className="text-sm font-semibold text-slate-900">{quantityText(lot)}</p>
        {lot.distance_band
          ? <p className="text-xs font-bold text-emerald-800" data-testid={`stock-card-band-${lot.lot_id}`}>{labelOf(options?.distance_bands, lot.distance_band)}</p>
          : <p className="text-xs font-medium text-slate-500">{REGION_LABEL}</p>}
        <div className="mt-auto flex items-center justify-between gap-2 pt-2">
          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">{labelOf(options?.conditions, lot.condition)}</span>
          <span className="font-mono text-xs text-slate-500" data-testid={`stock-card-lot-${lot.lot_id}`}>{lot.lot_id}</span>
        </div>
      </div>
    </Link>
  );
};

export const StockGrid = ({ limit = 24, empty = "No lots are live right now. New stock shows here as soon as it is approved." }) => {
  const [items, setItems] = useState(null);
  useEffect(() => {
    api.get("/public/stock", { params: { limit } }).then((r) => setItems(r.data.items)).catch(() => setItems([]));
  }, [limit]);
  if (!items) return <Loader2 className="mx-auto my-10 h-7 w-7 animate-spin text-emerald-700" />;
  if (!items.length) return <p className="rounded-xl border border-slate-200 bg-white p-6 text-base text-slate-600" data-testid="stock-empty">{empty}</p>;
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4" data-testid="stock-grid">
      {items.map((lot) => <StockCard key={lot.lot_id} lot={lot} />)}
    </div>
  );
};
