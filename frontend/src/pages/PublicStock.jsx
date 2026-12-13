import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { Logo } from "@/components/Shell";
import { StockGrid } from "@/components/Stock";
import { homeFor, useAuth } from "@/lib/auth";

export default function PublicStock() {
  const { user } = useAuth();
  return (
    <div className="min-h-screen" data-testid="public-stock-page">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Logo />
          {user
            ? <Link to={homeFor(user)} className="r9-btn r9-btn-outline min-h-[44px] px-4 text-sm" data-testid="stock-account-button">My account</Link>
            : <Link to="/signin" className="r9-btn r9-btn-outline min-h-[44px] px-4 text-sm" data-testid="stock-signin-button">Sign in</Link>}
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
        <Link to="/" className="inline-flex min-h-[44px] items-center gap-1 text-sm font-semibold text-slate-600" data-testid="stock-back-link"><ArrowLeft className="h-4 w-4" /> Home</Link>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">All live stock</h1>
        <p className="mt-1 text-base text-slate-600">Every battery lot live on R9 right now, all in Delhi NCR. Register as a buyer to see prices and ask R9 for a lot.</p>
        {!user && <Link to="/signin?intent=buyer" className="r9-btn r9-btn-primary mt-4" data-testid="stock-register-buyer-button">Register as a buyer</Link>}
        <div className="mt-6"><StockGrid limit={200} /></div>
      </main>
    </div>
  );
}
