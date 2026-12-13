import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRight, Factory, Loader2, Truck } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Logo } from "@/components/Shell";

const CHOICES = [
  { role: "supplier", title: "I want to sell (Supplier)", text: "I have used batteries to sell.", icon: Truck },
  { role: "buyer", title: "I want to buy (Buyer)", text: "I buy used batteries for recycling.", icon: Factory },
];

export default function ChooseRole() {
  const { user, setUser, logout } = useAuth();
  const navigate = useNavigate();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const intent = sessionStorage.getItem("r9_intent");
  const choices = intent === "buyer" ? [...CHOICES].reverse() : CHOICES;

  const choose = async (role) => {
    setBusy(role);
    setError("");
    try {
      const { data } = await api.post("/auth/role", { role });
      sessionStorage.removeItem("r9_intent");
      setUser(data);
      navigate(`/${role}/register`, { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      setBusy("");
    }
  };

  return (
    <div className="flex min-h-screen flex-col" data-testid="choose-role-page">
      <header className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-4 sm:px-6">
        <Logo />
        <button onClick={async () => { await logout(); navigate("/"); }} className="text-sm font-semibold text-slate-600 hover:text-slate-900" data-testid="logout-button">Sign out</button>
      </header>
      <div className="mx-auto w-full max-w-xl flex-1 px-4 py-8 sm:py-16">
        <h1 className="text-3xl font-extrabold tracking-tight text-[#132A1C] sm:text-4xl">What do you want to do on R9?</h1>
        <p className="mt-2 text-base text-slate-600">Signed in as <span className="font-semibold" data-testid="signed-in-email">{user.email}</span>. One email can be used for one of these only.</p>
        <div className="mt-8 space-y-4">
          {choices.map((c) => (
            <button key={c.role} disabled={!!busy} onClick={() => choose(c.role)} data-testid={`choose-role-${c.role}-button`}
              className="r9-card r9-rise flex w-full items-center gap-4 p-5 text-left transition-colors hover:border-emerald-600 hover:bg-emerald-50/40 disabled:opacity-60">
              <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-emerald-700 text-white"><c.icon className="h-7 w-7" /></span>
              <span className="flex-1">
                <span className="block text-xl font-bold text-slate-900">{c.title}</span>
                <span className="mt-1 block text-base text-slate-600">{c.text}</span>
              </span>
              {busy === c.role ? <Loader2 className="h-6 w-6 animate-spin text-emerald-700" /> : <ArrowRight className="h-6 w-6 text-slate-400" />}
            </button>
          ))}
        </div>
        {error && <p className="mt-4 text-sm font-medium text-red-600" data-testid="choose-role-error">{error}</p>}
      </div>
    </div>
  );
}
