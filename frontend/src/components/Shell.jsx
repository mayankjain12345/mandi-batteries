import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { Building2, ClipboardCheck, ClipboardList, Factory, FilePlus2, Home, Inbox, LayoutDashboard, Loader2, LogOut, Package, PlusCircle, Recycle, UserRound } from "lucide-react";
import { useAuth } from "@/lib/auth";

export const Logo = ({ to = "/" }) => (
  <Link to={to} className="flex items-center gap-2" data-testid="r9-logo-link">
    <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-700 text-white">
      <Recycle className="h-5 w-5" />
    </span>
    <span className="font-display text-2xl font-extrabold tracking-tight text-[#132A1C]">R9</span>
  </Link>
);

export const FullLoader = ({ offline = false }) => (
  <div className="flex min-h-screen flex-col items-center justify-center gap-3 px-6 text-center" data-testid="full-page-loader">
    <Loader2 className="h-8 w-8 animate-spin text-emerald-700" />
    {offline && <p className="text-base text-slate-700" data-testid="reconnecting-note">Connecting to R9. You are still signed in. Please wait a moment.</p>}
  </div>
);

const NAV = {
  supplier: [
    { to: "/supplier", label: "Home", icon: Home, end: true, id: "home" },
    { to: "/supplier/add-stock", label: "Add stock", icon: PlusCircle, id: "add-stock" },
    { to: "/supplier/listings", label: "My listings", icon: Package, id: "listings" },
    { to: "/supplier/profile", label: "Profile", icon: UserRound, id: "profile" },
  ],
  buyer: [
    { to: "/buyer", label: "Stock", icon: Package, end: true, id: "stock" },
    { to: "/buyer/requests", label: "My requests", icon: ClipboardList, id: "requests" },
    { to: "/buyer/requirements/new", label: "Post requirement", icon: FilePlus2, id: "post-requirement" },
    { to: "/buyer/profile", label: "Profile", icon: UserRound, id: "profile" },
  ],
  admin: [
    { to: "/admin", label: "Dashboard", icon: LayoutDashboard, end: true, id: "dashboard" },
    { to: "/admin/queue", label: "Verification", icon: ClipboardCheck, id: "queue" },
    { to: "/admin/listings", label: "Listings", icon: Package, id: "listings" },
    { to: "/admin/requests", label: "Requests", icon: Inbox, id: "requests" },
    { to: "/admin/suppliers", label: "Suppliers", icon: Building2, id: "suppliers" },
    { to: "/admin/buyers", label: "Buyers", icon: Factory, id: "buyers" },
  ],
};

const AREA = { supplier: "Supplier", buyer: "Buyer", admin: "Admin" };

export const Shell = ({ children }) => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const inChat = pathname.endsWith("/chat");
  const on = (it, isActive) => {
    if (inChat) return it.id === "add-stock";
    if (user.role === "buyer" && pathname.startsWith("/buyer/stock/")) return it.id === "stock";
    if (user.role === "buyer" && it.id === "requests") return isActive || (pathname.startsWith("/buyer/requirements/") && !pathname.endsWith("/new"));
    if (user.role === "admin" && it.id === "requests") return isActive || pathname.startsWith("/admin/requirements/");
    return isActive;
  };
  const items = NAV[user.role];
  const onLogout = async () => {
    await logout();
    navigate("/");
  };

  return (
    <div className="min-h-screen pb-24 md:pb-0" data-testid={`${user.role}-area`}>
      <header className="sticky top-0 z-40 border-b border-emerald-900/10 bg-white/90 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-4 sm:px-6">
          <Logo to="/" />
          <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-emerald-800" data-testid="area-label">
            {AREA[user.role]}
          </span>
          <nav className="ml-2 hidden items-center gap-1 md:flex">
            {items.map((it) => (
              <NavLink key={it.to} to={it.to} end={it.end} data-testid={`nav-${it.id}`}
                className={({ isActive }) => `rounded-lg px-3 py-2 text-sm font-semibold transition-colors ${on(it, isActive) ? "bg-emerald-700 text-white" : "text-slate-600 hover:bg-slate-100"}`}>
                {it.label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <span className="hidden max-w-[180px] truncate text-sm text-slate-500 xl:block" data-testid="signed-in-email">{user.email}</span>
            <button onClick={onLogout} className="flex h-11 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50" data-testid="logout-button">
              <LogOut className="h-4 w-4" /> Sign out
            </button>
          </div>
        </div>
      </header>
      <main key={pathname} className="r9-page mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-10">{children}</main>
      <nav className="fixed inset-x-0 bottom-0 z-40 flex border-t border-emerald-900/10 bg-white md:hidden" data-testid="mobile-bottom-nav">
        {items.map((it) => (
          <NavLink key={it.to} to={it.to} end={it.end} data-testid={`mobile-nav-${it.id}`}
            className={({ isActive }) => `flex min-h-[64px] flex-1 flex-col items-center justify-center gap-1 px-1 text-center text-[11px] font-semibold leading-tight transition-colors ${on(it, isActive) ? "text-emerald-700" : "text-slate-500"}`}>
            <it.icon className="h-5 w-5" />
            {it.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
};
