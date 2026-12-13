import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { Logo } from "@/components/Shell";
import { OrgForm } from "@/components/OrgForm";

export default function Register({ kind }) {
  const { user, refresh, setUser, logout } = useAuth();
  const navigate = useNavigate();
  const supplier = kind === "supplier";

  const submit = async (payload) => {
    await api.post(`/${kind}/organisation`, payload);
    await refresh();
    toast.success("Registration sent. The R9 team will review it.");
    navigate(`/${kind}`, { replace: true });
  };

  const switchRole = async () => {
    const other = supplier ? "buyer" : "supplier";
    const { data } = await api.post("/auth/role", { role: other });
    setUser(data);
    navigate(`/${other}/register`, { replace: true });
  };

  return (
    <div className="min-h-screen" data-testid={`${kind}-register-page`}>
      <header className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-4 sm:px-6">
        <Logo />
        <button onClick={async () => { await logout(); navigate("/"); }} className="text-sm font-semibold text-slate-600 hover:text-slate-900" data-testid="logout-button">Sign out</button>
      </header>
      <div className="mx-auto w-full max-w-2xl px-4 pb-16 pt-6 sm:pt-10">
        <p className="r9-label text-emerald-700">{supplier ? "Supplier registration" : "Buyer registration"}</p>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-[#132A1C] sm:text-4xl">{supplier ? "Register to sell batteries" : "Register to buy batteries"}</h1>
        <p className="mt-2 text-base text-slate-600">
          Fill in your details. The R9 team will check them before your account is active.{" "}
          <button onClick={switchRole} className="font-semibold text-emerald-700 underline" data-testid="switch-role-button">
            {supplier ? "I want to buy instead" : "I want to sell instead"}
          </button>
        </p>
        <div className="r9-card mt-8 p-5 sm:p-8">
          <OrgForm kind={kind} email={user.email} submitLabel="Submit for verification" onSubmit={submit} stepped />
        </div>
      </div>
    </div>
  );
}
