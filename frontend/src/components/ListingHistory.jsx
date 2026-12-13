import { formatDate, useOptions } from "@/lib/api";
import { statusLabel } from "@/components/ListingBits";

export const ListingHistory = ({ items, admin = false }) => {
  const options = useOptions();
  return (
    <ol className="space-y-4" data-testid="listing-history">
      {items.map((h) => (
        <li key={h.id} className="border-l-2 border-emerald-200 pl-4" data-testid={`listing-history-item-${h.id}`}>
          <p className="text-base font-semibold text-slate-900">
            {h.from_status === h.to_status && h.reason ? h.reason : h.from_status ? `${statusLabel(options, h.from_status)} → ${statusLabel(options, h.to_status)}` : statusLabel(options, h.to_status)}
          </p>
          {h.reason && h.from_status !== h.to_status && <p className="mt-0.5 whitespace-pre-wrap break-words text-sm text-slate-700">{h.reason}</p>}
          {admin && h.internal_note && <p className="mt-0.5 whitespace-pre-wrap break-words text-sm text-amber-800">Internal note: {h.internal_note}</p>}
          <p className="mt-0.5 text-xs text-slate-500">
            {admin ? `${h.actor_email} (${h.actor_role})` : h.by === "you" ? "You" : "R9 team"} · {formatDate(h.at)}
          </p>
        </li>
      ))}
    </ol>
  );
};
