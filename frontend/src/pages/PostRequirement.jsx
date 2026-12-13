import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage, fieldErrors, useOptions } from "@/lib/api";
import { Choice, DeliveryFields, EMPTY_DELIVERY, Err, Label } from "@/components/DeliveryFields";

export default function PostRequirement() {
  const navigate = useNavigate();
  const options = useOptions();
  const [org, setOrg] = useState(null);
  const [v, setV] = useState({ ...EMPTY_DELIVERY, battery_type: "", quantity: "", unit: "tons", frequency: "one_time" });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const set = (k, val) => { setV((p) => ({ ...p, [k]: val })); setErrors((p) => ({ ...p, [k]: undefined })); setFormError(""); };

  useEffect(() => {
    api.get("/buyer/organisation").then((r) => setOrg(r.data)).catch((e) => setFormError(errorMessage(e)));
  }, []);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setFormError("");
    try {
      const { data } = await api.post("/buyer/requirements", { ...v, quantity: v.quantity ? Number(v.quantity) : null, needed_by: v.needed_by || null });
      toast.success(`Requirement ${data.requirement_id} posted to R9.`);
      navigate(`/buyer/requirements/${data.id}`);
    } catch (err) {
      setErrors(fieldErrors(err));
      setFormError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (!org || !options) return formError ? <p className="text-red-600" data-testid="requirement-error">{formError}</p> : <Loader2 className="mx-auto mt-20 h-8 w-8 animate-spin text-emerald-700" />;
  return (
    <div className="mx-auto max-w-2xl" data-testid="post-requirement-page">
      <h1 className="text-3xl font-bold tracking-tight text-slate-900">Post a requirement</h1>
      <p className="mt-1 text-base text-slate-600">Need material that is not listed? Tell R9 what you need, for example 1,000 tons of lead-acid every month. The R9 team will look for it.</p>
      {org.status !== "verified" ? (
        <div className="mt-5 rounded-xl border-2 border-amber-300 bg-amber-50 p-5" data-testid="requirement-locked">
          <p className="text-lg font-bold text-slate-900">Opens after verification</p>
          <p className="mt-1 text-base text-slate-700">You can post requirements after the R9 team verifies your account.</p>
          <Link to="/buyer" className="r9-btn r9-btn-outline mt-4" data-testid="requirement-locked-home-link">See live stock</Link>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="r9-card mt-5 space-y-5 p-4 sm:p-6" data-testid="requirement-form">
          <div>
            <Label>Battery type</Label>
            <select className="r9-input" value={v.battery_type} onChange={(e) => set("battery_type", e.target.value)} data-testid="requirement-type-select">
              <option value="">Choose battery type</option>
              {options.battery_types.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
            </select>
            <Err id="battery_type" errors={errors} />
          </div>
          <div>
            <Label>How much do you need?</Label>
            <div className="flex gap-2">
              <input className="r9-input flex-1" inputMode="decimal" placeholder="e.g. 1000" value={v.quantity} onChange={(e) => set("quantity", e.target.value.replace(/[^0-9.]/g, ""))} data-testid="requirement-quantity-input" />
              <select className="r9-input w-28" value={v.unit} onChange={(e) => set("unit", e.target.value)} aria-label="Unit" data-testid="requirement-unit-select">
                {options.requirement_units.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}
              </select>
            </div>
            <Err id="quantity" errors={errors} /><Err id="unit" errors={errors} />
          </div>
          <div>
            <Label>How often?</Label>
            <div className="grid grid-cols-2 gap-2">
              {options.requirement_frequencies.map((f) => <Choice key={f.id} on={v.frequency === f.id} onClick={() => set("frequency", f.id)} testId={`requirement-frequency-${f.id}`}>{f.label}</Choice>)}
            </div>
            <Err id="frequency" errors={errors} />
          </div>
          <DeliveryFields v={v} set={set} errors={errors} notesHint="e.g. only tubular batteries, minimum 5 tons per truck" />
          {formError && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-700" data-testid="form-error">{formError}</p>}
          <button type="submit" disabled={saving} className="r9-btn r9-btn-primary w-full sm:w-auto" data-testid="requirement-submit-button">{saving && <Loader2 className="h-5 w-5 animate-spin" />} Post requirement to R9</button>
        </form>
      )}
    </div>
  );
}
