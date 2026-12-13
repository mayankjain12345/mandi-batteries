import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import { OrgList } from "@/components/OrgList";

const TABS = [
  { id: "", label: "All" },
  { id: "supplier", label: "Suppliers" },
  { id: "buyer", label: "Buyers" },
];

export default function AdminQueue() {
  const [params, setParams] = useSearchParams();
  const kind = params.get("kind") || "";
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setData(null);
    api.get("/admin/organisations", { params: { status: "pending", kind: kind || undefined, oldest_first: true, limit: 200 } })
      .then((r) => setData(r.data)).catch((e) => setError(errorMessage(e)));
  }, [kind]);

  return (
    <div data-testid="admin-queue-page">
      <h1 className="text-3xl font-extrabold tracking-tight text-[#132A1C] sm:text-4xl">Verification queue</h1>
      <p className="mt-2 text-base text-slate-600">Suppliers and buyers waiting for a check. Oldest first.</p>
      <div className="mt-6 flex gap-2" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={kind === t.id} onClick={() => setParams(t.id ? { kind: t.id } : {})} data-testid={`queue-tab-${t.id || "all"}`}
            className={`min-h-[44px] rounded-lg px-4 text-sm font-semibold transition-colors ${kind === t.id ? "bg-emerald-700 text-white" : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}>
            {t.label}
          </button>
        ))}
      </div>
      <div className="mt-6">
        {error && <p className="text-red-600" data-testid="admin-queue-error">{error}</p>}
        {!data && !error && <Loader2 className="mx-auto mt-10 h-8 w-8 animate-spin text-emerald-700" />}
        {data && (
          <>
            <p className="mb-3 text-sm text-slate-500" data-testid="queue-count">{data.total} waiting</p>
            <OrgList items={data.items} empty="Nothing is waiting for verification." testId="queue-list" queue />
          </>
        )}
      </div>
    </div>
  );
}
