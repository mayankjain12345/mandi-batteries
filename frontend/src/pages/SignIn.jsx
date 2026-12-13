import { useEffect, useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowLeft, Loader2, Mail } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import { homeFor, useAuth } from "@/lib/auth";
import { FullLoader, Logo } from "@/components/Shell";

export default function SignIn() {
  const { user, loading, signIn } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [step, setStep] = useState("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);

  useEffect(() => {
    const intent = params.get("intent");
    if (intent === "supplier" || intent === "buyer") sessionStorage.setItem("r9_intent", intent);
  }, [params]);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  if (loading) return <FullLoader />;
  if (user) return <Navigate to={homeFor(user)} replace />;

  const requestCode = async (e) => {
    e?.preventDefault();
    setError("");
    const clean = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      setError("Enter a valid email address.");
      return;
    }
    setBusy(true);
    try {
      const { data } = await api.post("/auth/request-code", { email: clean });
      setEmail(clean);
      setCode("");
      setStep("code");
      setWait(data.resend_after);
    } catch (err) {
      const retry = err.response?.data?.detail?.retry_after;
      if (retry) {
        setEmail(clean);
        setStep("code");
        setWait(retry);
      }
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const verify = async (e) => {
    e.preventDefault();
    setError("");
    if (!/^[0-9]{6}$/.test(code)) {
      setError("Enter the 6-digit code from your email.");
      return;
    }
    setBusy(true);
    try {
      const { data } = await api.post("/auth/verify-code", { email, code });
      signIn(data.token, data.user);
      navigate(homeFor(data.user), { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col" data-testid="signin-page">
      <header className="mx-auto flex h-16 w-full max-w-6xl items-center px-4 sm:px-6"><Logo /></header>
      <div className="mx-auto w-full max-w-md flex-1 px-4 py-8 sm:py-16">
        <div className="r9-card r9-rise p-6 sm:p-8">
          {step === "email" ? (
            <form onSubmit={requestCode} noValidate>
              <h1 className="text-3xl font-extrabold tracking-tight text-[#132A1C]">Sign in to R9</h1>
              <p className="mt-2 text-base text-slate-600">Enter your email. We will send you a 6-digit code. No password needed.</p>
              <label htmlFor="email" className="mb-1.5 mt-8 block text-sm font-semibold text-slate-800">Email</label>
              <input id="email" type="email" autoComplete="email" autoFocus className="r9-input" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} data-testid="auth-email-input" />
              {error && <p className="mt-3 text-sm font-medium text-red-600" data-testid="auth-error">{error}</p>}
              <button type="submit" disabled={busy} className="r9-btn r9-btn-primary mt-6 w-full" data-testid="auth-send-code-button">
                {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Mail className="h-5 w-5" />} Send code
              </button>
            </form>
          ) : (
            <form onSubmit={verify} noValidate>
              <button type="button" onClick={() => { setStep("email"); setError(""); }} className="mb-4 flex items-center gap-1 text-sm font-semibold text-slate-600 hover:text-slate-900" data-testid="auth-change-email-button">
                <ArrowLeft className="h-4 w-4" /> Change email
              </button>
              <h1 className="text-3xl font-extrabold tracking-tight text-[#132A1C]">Enter your code</h1>
              <p className="mt-2 text-base text-slate-600">
                We sent a 6-digit code to <span className="font-semibold text-slate-900" data-testid="auth-code-sent-to">{email}</span>. It works for 10 minutes.
              </p>
              <label htmlFor="code" className="mb-1.5 mt-8 block text-sm font-semibold text-slate-800">6-digit code</label>
              <input id="code" inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={6} className="r9-input text-center font-mono text-2xl tracking-[0.5em]" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} data-testid="auth-code-input" />
              {error && <p className="mt-3 text-sm font-medium text-red-600" data-testid="auth-error">{error}</p>}
              <button type="submit" disabled={busy} className="r9-btn r9-btn-primary mt-6 w-full" data-testid="auth-verify-code-button">
                {busy && <Loader2 className="h-5 w-5 animate-spin" />} Sign in
              </button>
              <button type="button" disabled={wait > 0 || busy} onClick={requestCode} className="mt-4 w-full py-3 text-sm font-semibold text-emerald-700 disabled:text-slate-400" data-testid="auth-resend-code-button">
                {wait > 0 ? `Send a new code in ${wait}s` : "Send a new code"}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
