import { CheckCircle2, Clock, XCircle } from "lucide-react";

const STYLES = {
  pending: { cls: "bg-amber-50 text-amber-800 border-amber-200", label: "Pending", Icon: Clock },
  verified: { cls: "bg-emerald-50 text-emerald-800 border-emerald-200", label: "Verified", Icon: CheckCircle2 },
  rejected: { cls: "bg-red-50 text-red-800 border-red-200", label: "Rejected", Icon: XCircle },
};

export const StatusBadge = ({ status, testId = "status-badge" }) => {
  const s = STYLES[status] || STYLES.pending;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-bold uppercase tracking-wider ${s.cls}`} data-testid={testId} data-status={status}>
      <s.Icon className="h-3.5 w-3.5" /> {s.label}
    </span>
  );
};

export const CheckPill = ({ ok, label, testId }) => (
  <span className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold ${ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-800"}`} data-testid={testId} data-ok={ok ? "true" : "false"}>
    {ok ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />} {label}: {ok ? "Pass" : "Fail"}
  </span>
);
