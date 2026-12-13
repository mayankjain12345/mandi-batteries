import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, Clock, Loader2, PlusCircle, XCircle } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import { StatusBadge } from "@/components/StatusBadge";
import { BuyerStock } from "@/components/BuyerStock";
import { ListingRow } from "@/components/ListingBits";

const STATES = {
  pending: {
    Icon: Clock, box: "border-amber-300 bg-amber-50", icon: "bg-amber-100 text-amber-700", title: "Verification pending",
    text: "The R9 team is reviewing your details, including your GST and PAN. You do not need to do anything right now.",
  },
  verified: {
    Icon: CheckCircle2, box: "border-emerald-300 bg-emerald-50", icon: "bg-emerald-100 text-emerald-700", title: "You are verified",
    text: "The R9 team has checked and approved your details. Your account is active.",
  },
  rejected: {
    Icon: XCircle, box: "border-red-300 bg-red-50", icon: "bg-red-100 text-red-700", title: "Verification not approved",
    text: "The R9 team could not approve your details. Please read the reason, fix your details and send them again.",
  },
};

const SupplierStock = () => {
  const [data, setData] = useState(null);
  useEffect(() => {
    api.get("/supplier/listings").then((r) => setData(r.data)).catch(() => setData({ items: [], counts: {} }));
  }, []);
  return (
    <section className="mt-8" data-testid="supplier-home-stock">
      <Link to="/supplier/add-stock" className="r9-btn r9-btn-primary min-h-[64px] w-full text-lg" data-testid="home-add-stock-button"><PlusCircle className="h-6 w-6" /> Add stock</Link>
      <p className="mt-2 text-sm text-slate-600">You can add stock now. It goes live once your account is verified and the R9 team approves the listing.</p>
      <div className="mt-6 flex items-center justify-between">
        <h2 className="text-xl font-bold text-slate-900">My listings</h2>
        <Link to="/supplier/listings" className="min-h-[44px] content-center text-sm font-semibold text-emerald-700 underline" data-testid="home-my-listings-link">See all</Link>
      </div>
      {!data && <Loader2 className="mx-auto my-6 h-6 w-6 animate-spin text-emerald-700" />}
      {data && data.items.length === 0 && <p className="r9-card mt-2 p-5 text-base text-slate-600" data-testid="home-no-listings">You have no listings yet. Tap Add stock to list your batteries.</p>}
      {data && data.items.length > 0 && (
        <ul className="r9-card mt-2 divide-y divide-slate-100 overflow-hidden" data-testid="home-listings-list">
          {data.items.slice(0, 5).map((l) => <li key={l.id}><ListingRow listing={l} to={`/supplier/listings/${l.id}`} /></li>)}
        </ul>
      )}
    </section>
  );
};

export default function PortalHome({ kind }) {
  const [org, setOrg] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api.get(`/${kind}/organisation`).then((r) => setOrg(r.data)).catch((e) => setError(errorMessage(e)));
  }, [kind]);

  if (error) return <p className="text-red-600" data-testid="home-error">{error}</p>;
  if (!org) return <Loader2 className="mx-auto mt-20 h-8 w-8 animate-spin text-emerald-700" />;
  const s = STATES[org.status];

  return (
    <div className={kind === "buyer" ? "" : "mx-auto max-w-2xl"} data-testid={`${kind}-home-page`}>
      <p className="r9-label">{kind === "supplier" ? "Supplier account" : "Buyer account"}</p>
      <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-900" data-testid="home-org-name">{org.name}</h1>

      <div className={`mt-5 rounded-xl border-2 p-4 sm:p-5 ${s.box}`} data-testid="verification-status-card" data-status={org.status}>
        <div className="flex items-start gap-3">
          <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${s.icon}`}><s.Icon className="h-6 w-6" /></span>
          <div className="min-w-0 flex-1">
            <StatusBadge status={org.status} testId="home-status-badge" />
            <h2 className="mt-2 text-xl font-bold text-slate-900" data-testid="verification-status-title">{s.title}</h2>
            <p className="mt-1 text-base text-slate-700">{s.text}</p>
          </div>
        </div>
        {org.status === "rejected" && (
          <div className="mt-4">
            <div className="rounded-lg border border-red-200 bg-white p-4" data-testid="rejection-reason-box">
              <p className="r9-label text-red-700">Reason from R9</p>
              <p className="mt-1 whitespace-pre-wrap break-words text-base text-slate-900" data-testid="rejection-reason-text">{org.rejection_reason}</p>
            </div>
            <Link to={`/${kind}/profile?edit=1`} className="r9-btn r9-btn-primary mt-4 w-full sm:w-auto" data-testid="fix-and-resubmit-button">Fix details and resubmit</Link>
          </div>
        )}
        <Link to={`/${kind}/profile`} className="mt-3 inline-block min-h-[44px] content-center text-sm font-semibold text-emerald-700 underline" data-testid="home-view-profile-link">View my details</Link>
      </div>

      {kind === "supplier" ? <SupplierStock /> : (
        <section className="mt-8" data-testid="buyer-home-stock">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">Live stock</h2>
          <p className="mt-1 text-base text-slate-600" data-testid="buyer-stock-note">
            {org.status === "verified" ? "Lots nearest to your registered location come first. Open a lot to see the price range and ask R9 for it." : "These lots are live on R9. Price, distance and requesting lots open after your account is verified."}
          </p>
          <div className="mt-4"><BuyerStock verified={org.status === "verified"} /></div>
        </section>
      )}
    </div>
  );
}
