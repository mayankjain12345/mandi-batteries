import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import { OrgList } from "@/components/OrgList";
import { ListingRow } from "@/components/ListingBits";

const Stat = ({ label, value, to, tone = "slate", testId }) => {
  const Tag = to ? Link : "div";
  return (
    <Tag to={to} className={`r9-card block p-5 ${to ? "transition-colors hover:border-emerald-600" : ""}`} data-testid={`${testId}-card`}>
      <p className="r9-label">{label}</p>
      <p className={`mt-2 font-display text-4xl font-extrabold ${tone === "amber" ? "text-amber-700" : "text-[#132A1C]"}`} data-testid={testId}>{value}</p>
    </Tag>
  );
};

export default function AdminDashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api.get("/admin/dashboard").then((r) => setData(r.data)).catch((e) => setError(errorMessage(e)));
  }, []);

  if (error) return <p className="text-red-600" data-testid="admin-dashboard-error">{error}</p>;
  if (!data) return <Loader2 className="mx-auto mt-20 h-8 w-8 animate-spin text-emerald-700" />;

  return (
    <div data-testid="admin-dashboard-page">
      <h1 className="text-3xl font-extrabold tracking-tight text-[#132A1C] sm:text-4xl">Dashboard</h1>
      <div className="mt-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label="Listings to review" value={data.listings_in_review} to="/admin/listings" tone="amber" testId="stat-listings-in-review" />
        <Stat label="Open requests" value={data.open_requests} to="/admin/requests" tone="amber" testId="stat-open-requests" />
        <Stat label="Open requirements" value={data.open_requirements} to="/admin/requests?view=requirements" tone="amber" testId="stat-open-requirements" />
        <Stat label="Pending suppliers" value={data.suppliers.pending} to="/admin/queue?kind=supplier" tone="amber" testId="stat-pending-suppliers" />
        <Stat label="Pending buyers" value={data.buyers.pending} to="/admin/queue?kind=buyer" tone="amber" testId="stat-pending-buyers" />
        <Stat label="All suppliers" value={data.suppliers.total} to="/admin/suppliers" testId="stat-total-suppliers" />
        <Stat label="All buyers" value={data.buyers.total} to="/admin/buyers" testId="stat-total-buyers" />
        <Stat label="New in 7 days" value={data.new_signups_7_days} testId="stat-new-signups" />
      </div>

      <div className="mt-10 grid grid-cols-1 gap-10 lg:grid-cols-2">
        <section>
          <h2 className="mb-3 text-base font-bold text-slate-900 md:text-lg">Suppliers waiting for verification</h2>
          <OrgList items={data.pending_suppliers} empty="No suppliers are waiting." testId="dashboard-pending-suppliers" queue />
        </section>
        <section>
          <h2 className="mb-3 text-base font-bold text-slate-900 md:text-lg">Buyers waiting for verification</h2>
          <OrgList items={data.pending_buyers} empty="No buyers are waiting." testId="dashboard-pending-buyers" queue />
        </section>
      </div>

      <section className="mt-10" data-testid="dashboard-requests-by-stage">
        <h2 className="mb-3 text-base font-bold text-slate-900 md:text-lg">Requests by stage</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[["new", "New"], ["matching", "Matching"], ["offer_sent", "Offer sent"], ["confirmed", "Confirmed"]].map(([id, label]) => (
            <Link key={id} to="/admin/requests" className="r9-card r9-lift block p-4" data-testid={`dashboard-stage-${id}`}>
              <p className="text-sm font-semibold text-slate-600">{label}</p>
              <p className="mt-1 text-2xl font-extrabold text-slate-900">{data.requests_by_stage[id] ?? 0}</p>
            </Link>
          ))}
        </div>
      </section>

      <section className="mt-10">
        <h2 className="mb-3 text-base font-bold text-slate-900 md:text-lg">Listings waiting for review</h2>
        {data.listings_waiting.length === 0
          ? <p className="r9-card p-6 text-base text-slate-500" data-testid="dashboard-listings-empty">No listings are waiting.</p>
          : <ul className="r9-card divide-y divide-slate-100 overflow-hidden" data-testid="dashboard-listings-waiting">{data.listings_waiting.map((l) => <li key={l.id}><ListingRow listing={l} to={`/admin/listings/${l.id}`} supplierName={l.supplier?.name} /></li>)}</ul>}
      </section>

      <section className="mt-10">
        <h2 className="mb-3 text-base font-bold text-slate-900 md:text-lg">New sign-ups</h2>
        <OrgList items={data.recent_signups} empty="No one has registered yet." testId="dashboard-recent-signups" />
      </section>
    </div>
  );
}
