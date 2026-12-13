import { useEffect, useState } from "react";
import { Loader2, Search } from "lucide-react";
import { api, errorMessage, useOptions } from "@/lib/api";
import { OrgList } from "@/components/OrgList";

export default function AdminRecords({ kind }) {
  const options = useOptions();
  const [filters, setFilters] = useState({ q: "", status: "", org_type: "", city: "" });
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const supplier = kind === "supplier";
  const set = (k, v) => setFilters((f) => ({ ...f, [k]: v }));

  useEffect(() => {
    const t = setTimeout(() => {
      const params = Object.fromEntries(Object.entries({ kind, ...filters, limit: 200 }).filter(([, v]) => v !== ""));
      api.get("/admin/organisations", { params }).then((r) => { setData(r.data); setError(""); }).catch((e) => setError(errorMessage(e)));
    }, 300);
    return () => clearTimeout(t);
  }, [kind, filters]);

  const types = options ? (supplier ? options.supplier_types : options.buyer_types) : [];

  return (
    <div data-testid={`admin-${kind}s-page`}>
      <h1 className="text-3xl font-extrabold tracking-tight text-[#132A1C] sm:text-4xl">{supplier ? "Suppliers" : "Buyers"}</h1>
      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-400" />
          <input className="r9-input pl-10" placeholder="Search name, email, mobile, GST" value={filters.q} onChange={(e) => set("q", e.target.value)} data-testid="admin-search-input" aria-label="Search" />
        </div>
        <select className="r9-input" value={filters.status} onChange={(e) => set("status", e.target.value)} data-testid="admin-filter-status-select" aria-label="Status">
          <option value="">All statuses</option>
          <option value="pending">Pending</option>
          <option value="verified">Verified</option>
          <option value="rejected">Rejected</option>
        </select>
        <select className="r9-input" value={filters.org_type} onChange={(e) => set("org_type", e.target.value)} data-testid="admin-filter-type-select" aria-label="Type">
          <option value="">All types</option>
          {types.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
        </select>
        <input className="r9-input" placeholder="City" value={filters.city} onChange={(e) => set("city", e.target.value)} data-testid="admin-filter-city-input" aria-label="City" />
      </div>
      <div className="mt-6">
        {error && <p className="text-red-600" data-testid="admin-records-error">{error}</p>}
        {!data && !error && <Loader2 className="mx-auto mt-10 h-8 w-8 animate-spin text-emerald-700" />}
        {data && (
          <>
            <p className="mb-3 text-sm text-slate-500" data-testid="records-count">
              {data.items.length < data.total ? `Showing ${data.items.length} of ${data.total}` : `${data.total} ${data.total === 1 ? "record" : "records"}`}
            </p>
            <OrgList items={data.items} empty="No records match." testId="records-list" />
          </>
        )}
      </div>
    </div>
  );
}
