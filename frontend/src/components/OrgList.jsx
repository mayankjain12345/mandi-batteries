import { Link, useNavigate } from "react-router-dom";
import { AlertTriangle, ChevronRight } from "lucide-react";
import { formatDate, labelOf, useOptions } from "@/lib/api";
import { StatusBadge } from "@/components/StatusBadge";

const SampleTag = () => <span className="ml-2 rounded-md bg-slate-900 px-1.5 py-0.5 align-middle text-[10px] font-bold uppercase tracking-wider text-white">Sample</span>;

export const OrgList = ({ items, empty = "Nothing here yet.", testId = "org-list", queue = false }) => {
  const options = useOptions();
  const navigate = useNavigate();
  if (!items.length) return <p className="r9-card p-6 text-base text-slate-500" data-testid={`${testId}-empty`}>{empty}</p>;
  const typeOf = (o) => labelOf(options ? (o.kind === "supplier" ? options.supplier_types : options.buyer_types) : [], o.org_type);
  const when = (o) => (queue ? `Submitted ${formatDate(o.updated_at)}` : formatDate(o.created_at));
  return (
    <div className="r9-card overflow-hidden" data-testid={testId}>
      <table className="hidden w-full text-left text-sm md:table">
        <thead className="bg-slate-100 text-xs font-bold uppercase tracking-wider text-slate-700">
          <tr><th className="px-4 py-3">Business</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">City</th><th className="px-4 py-3">Contact</th><th className="px-4 py-3">{queue ? "Submitted" : "Registered"}</th><th className="px-4 py-3">Status</th></tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          {items.map((o) => (
            <tr key={o.id} onClick={() => navigate(`/admin/organisations/${o.id}`)} className="cursor-pointer hover:bg-slate-50" data-testid={`org-table-row-${o.id}`}>
              <td className="max-w-[260px] px-4 py-3">
                <Link to={`/admin/organisations/${o.id}`} className="font-bold text-slate-900 hover:underline" onClick={(e) => e.stopPropagation()}>{o.name}</Link>{o.is_sample && <SampleTag />}
                {!o.checks.pan_matches_gstin && !o.is_sample && <AlertTriangle className="ml-1.5 inline h-4 w-4 text-amber-600" aria-label="GST and PAN do not match" />}
                <p className="truncate text-xs text-slate-500">{o.email}</p>
              </td>
              <td className="px-4 py-3 text-slate-700"><span className="capitalize">{o.kind}</span> · {typeOf(o)}</td>
              <td className="px-4 py-3 text-slate-700">{o.city}</td>
              <td className="px-4 py-3 font-mono text-xs text-slate-700">{o.mobile}</td>
              <td className="whitespace-nowrap px-4 py-3 text-slate-600">{formatDate(queue ? o.updated_at : o.created_at)}</td>
              <td className="px-4 py-3"><StatusBadge status={o.status} testId={`org-table-status-${o.id}`} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="divide-y divide-slate-100 md:hidden">
        {items.map((o) => (
          <li key={o.id}>
            <Link to={`/admin/organisations/${o.id}`} className="flex min-h-[72px] items-center gap-3 px-4 py-3" data-testid={`org-row-${o.id}`}>
              <div className="min-w-0 flex-1">
                <p className="truncate text-base font-bold text-slate-900" data-testid={`org-row-name-${o.id}`}>{o.name}{o.is_sample && <SampleTag />}</p>
                <p className="mt-0.5 truncate text-sm text-slate-500"><span className="font-semibold capitalize text-slate-700">{o.kind}</span> · {typeOf(o)} · {o.city}</p>
                <p className="mt-0.5 truncate text-xs text-slate-400">{when(o)}</p>
              </div>
              {!o.checks.pan_matches_gstin && !o.is_sample && <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600" aria-label="GST and PAN do not match" data-testid={`org-row-flag-${o.id}`} />}
              <StatusBadge status={o.status} testId={`org-row-status-${o.id}`} />
              <ChevronRight className="h-5 w-5 shrink-0 text-slate-400" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
};
