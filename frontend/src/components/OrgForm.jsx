import { useState } from "react";
import { AlertTriangle, Check, Loader2 } from "lucide-react";
import { api, errorMessage, fieldErrors, useOptions } from "@/lib/api";

const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;

const cleanMobile = (raw) => {
  let d = raw.replace(/\D/g, "");
  if (d.length > 10 && d.startsWith("91")) d = d.slice(2);
  else if (d.length > 10 && d.startsWith("0")) d = d.slice(1);
  return d.slice(0, 10);
};

const EMPTY = { name: "", org_type: "", contact_person: "", mobile: "", address: "", city: "", state: "", pincode: "", gstin: "", pan: "", materials: [], monthly_volume_value: "", monthly_volume_unit: "tons" };

export const toFormValues = (org) => ({
  ...EMPTY,
  ...Object.fromEntries(Object.keys(EMPTY).filter((k) => org[k] !== undefined && org[k] !== null).map((k) => [k, org[k]])),
  monthly_volume_value: org.monthly_volume ? String(org.monthly_volume.value) : "",
  monthly_volume_unit: org.monthly_volume?.unit || "tons",
});

const Field = ({ id, label, error, hint, children }) => (
  <div>
    <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-slate-800">{label}</label>
    {children}
    {hint && !error && <p className="mt-1.5 text-sm text-slate-500">{hint}</p>}
    {error && <p className="mt-1.5 text-sm font-medium text-red-600" data-testid={`error-${id}`}>{error}</p>}
  </div>
);

function clientErrors(kind, v) {
  const e = {};
  if (v.name.trim().length < 2) e.name = kind === "supplier" ? "Business name is required." : "Company name is required.";
  if (!v.org_type) e.org_type = `Choose the ${kind} type.`;
  if (v.contact_person.trim().length < 2) e.contact_person = "Contact person name is required.";
  if (!/^[6-9][0-9]{9}$/.test(v.mobile)) e.mobile = "Enter a 10-digit Indian mobile number starting with 6, 7, 8 or 9.";
  if (v.address.trim().length < 5) e.address = "Enter the full address.";
  if (v.city.trim().length < 2) e.city = "City is required.";
  if (!v.state) e.state = "Choose a state from the list.";
  if (!/^[1-9][0-9]{5}$/.test(v.pincode)) e.pincode = "Pincode must be 6 digits.";
  if (!GSTIN_RE.test(v.gstin)) e.gstin = "GST number is not in the right format. It has 15 characters, like 07ABCDE1234F1Z5.";
  if (!PAN_RE.test(v.pan)) e.pan = "PAN is not in the right format. It has 10 characters, like ABCDE1234F.";
  if (!v.materials.length) e.materials = "Choose at least one battery type.";
  if (kind === "buyer" && !(Number(v.monthly_volume_value) > 0)) e.monthly_volume_value = "Enter your approximate monthly volume as a number above 0.";
  return e;
}

const STEP_FIELDS = [["name", "org_type", "contact_person", "mobile"], ["address", "city", "state", "pincode"], ["gstin", "pan", "materials", "monthly_volume_value", "monthly_volume_unit"]];
const STEP_TITLES = ["Business", "Location", "GST, PAN and batteries"];

export const OrgForm = ({ kind, email, initial, submitLabel, onSubmit, onCancel, stepped = false }) => {
  const [step, setStep] = useState(0);
  const show = (i) => !stepped || step === i;
  const options = useOptions();
  const [v, setV] = useState(initial || EMPTY);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const supplier = kind === "supplier";

  const set = (k, val) => {
    setV((p) => ({ ...p, [k]: val }));
    setErrors((p) => ({ ...p, [k]: undefined }));
  };
  const cls = (k) => `r9-input ${errors[k] ? "r9-input-error" : ""}`;
  const toggleMaterial = (id) => set("materials", v.materials.includes(id) ? v.materials.filter((m) => m !== id) : [...v.materials, id]);

  const PIN_UNKNOWN = "We could not find this pincode in India. Please check it.";
  const checkPincode = async () => {
    if (!/^[1-9][0-9]{5}$/.test(v.pincode)) return true;
    try {
      const { data } = await api.get(`/meta/pincode/${v.pincode}`);
      if (!data.valid) setErrors((p) => ({ ...p, pincode: PIN_UNKNOWN }));
      return data.valid;
    } catch (e) {
      return true;
    }
  };

  const mismatch = GSTIN_RE.test(v.gstin) && PAN_RE.test(v.pan) && v.gstin.slice(2, 12) !== v.pan;

  const submit = async (e) => {
    e.preventDefault();
    setFormError("");
    const found = clientErrors(kind, v);
    setErrors(found);
    if (Object.keys(found).length) {
      setFormError("Please fix the highlighted fields.");
      const bad = STEP_FIELDS.findIndex((f) => f.some((k) => found[k]));
      if (stepped && bad >= 0) setStep(bad);
      return;
    }
    setSaving(true);
    try {
      await onSubmit({
        ...v,
        monthly_volume_value: supplier ? null : Number(v.monthly_volume_value),
        monthly_volume_unit: supplier ? null : v.monthly_volume_unit,
      });
    } catch (err) {
      const fe = fieldErrors(err);
      setErrors(fe);
      setFormError(errorMessage(err));
      const bad = STEP_FIELDS.findIndex((f) => f.some((k) => fe[k]));
      if (stepped && bad >= 0) setStep(bad);
    } finally {
      setSaving(false);
    }
  };

  const next = async () => {
    const all = clientErrors(kind, v);
    const found = Object.fromEntries(STEP_FIELDS[step].filter((k) => all[k] || errors[k]).map((k) => [k, all[k] || errors[k]]));
    if (step === 1 && !found.pincode && !(await checkPincode())) found.pincode = PIN_UNKNOWN;
    setErrors(found);
    setFormError(Object.keys(found).length ? "Please fix the highlighted fields." : "");
    if (!Object.keys(found).length) {
      setStep(step + 1);
      window.scrollTo({ top: 0 });
    }
  };

  if (!options) return <Loader2 className="mx-auto my-10 h-6 w-6 animate-spin text-emerald-700" />;
  const types = supplier ? options.supplier_types : options.buyer_types;

  return (
    <form onSubmit={submit} noValidate className="space-y-8" data-testid={`${kind}-org-form`}>
      {stepped && (
        <div data-testid="reg-step-indicator">
          <p className="text-sm font-bold uppercase tracking-wider text-emerald-700">Step {step + 1} of 3: {STEP_TITLES[step]}</p>
          <div className="mt-2 flex gap-1.5">{[0, 1, 2].map((i) => <span key={i} className={`h-2 flex-1 rounded-full ${i <= step ? "bg-emerald-700" : "bg-slate-200"}`} />)}</div>
        </div>
      )}
      {show(0) && <section className="space-y-5">
        <h2 className="text-base font-bold text-slate-900 md:text-lg">{supplier ? "Your business" : "Your company"}</h2>
        <Field id="name" label={supplier ? "Business name" : "Company name"} error={errors.name}>
          <input id="name" className={cls("name")} value={v.name} onChange={(e) => set("name", e.target.value)} data-testid="reg-name-input" />
        </Field>
        <Field id="org_type" label={supplier ? "Supplier type" : "Buyer type"} error={errors.org_type}>
          <div className="grid grid-cols-2 gap-2">
            {types.map((t) => (
              <button type="button" key={t.id} onClick={() => set("org_type", t.id)} data-testid={`reg-type-${t.id}`} aria-pressed={v.org_type === t.id}
                className={`min-h-[52px] rounded-lg border px-3 text-base font-semibold transition-colors ${v.org_type === t.id ? "border-emerald-700 bg-emerald-700 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}>
                {t.label}
              </button>
            ))}
          </div>
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field id="contact_person" label="Contact person" error={errors.contact_person}>
            <input id="contact_person" className={cls("contact_person")} value={v.contact_person} onChange={(e) => set("contact_person", e.target.value)} data-testid="reg-contact-person-input" />
          </Field>
          <Field id="mobile" label="Mobile number" error={errors.mobile} hint="10 digits, without +91.">
            <input id="mobile" inputMode="numeric" className={cls("mobile")} value={v.mobile} onChange={(e) => set("mobile", cleanMobile(e.target.value))} data-testid="reg-mobile-input" />
          </Field>
        </div>
        <Field id="email" label="Email" hint="This is the email you signed in with.">
          <input id="email" className="r9-input" value={email} disabled data-testid="reg-email-input" />
        </Field>
      </section>}

      {show(1) && <section className="space-y-5">
        <h2 className="text-base font-bold text-slate-900 md:text-lg">{supplier ? "Address" : "Plant or delivery location"}</h2>
        <Field id="address" label="Address" error={errors.address}>
          <textarea id="address" rows={2} className={`${cls("address")} py-3`} value={v.address} onChange={(e) => set("address", e.target.value)} data-testid="reg-address-input" />
        </Field>
        <div className="grid gap-5 sm:grid-cols-3">
          <Field id="city" label="City" error={errors.city}>
            <input id="city" className={cls("city")} value={v.city} onChange={(e) => set("city", e.target.value)} data-testid="reg-city-input" />
          </Field>
          <Field id="state" label="State" error={errors.state}>
            <select id="state" className={cls("state")} value={v.state} onChange={(e) => set("state", e.target.value)} data-testid="reg-state-select">
              <option value="">Choose state</option>
              {options.states.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </Field>
          <Field id="pincode" label="Pincode" error={errors.pincode}>
            <input id="pincode" inputMode="numeric" maxLength={6} className={cls("pincode")} value={v.pincode} onChange={(e) => set("pincode", e.target.value.replace(/\D/g, ""))} onBlur={checkPincode} data-testid="reg-pincode-input" />
          </Field>
        </div>
      </section>}

      {show(2) && <section className="space-y-5">
        <h2 className="text-base font-bold text-slate-900 md:text-lg">Tax details</h2>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field id="gstin" label="GST number" error={errors.gstin} hint="15 characters. Example: 07ABCDE1234F1Z5">
            <input id="gstin" maxLength={15} autoCapitalize="characters" className={`${cls("gstin")} font-mono uppercase`} value={v.gstin} onChange={(e) => set("gstin", e.target.value.toUpperCase().replace(/\s/g, ""))} data-testid="reg-gstin-input" />
          </Field>
          <Field id="pan" label="PAN" error={errors.pan} hint="10 characters. Example: ABCDE1234F">
            <input id="pan" maxLength={10} autoCapitalize="characters" className={`${cls("pan")} font-mono uppercase`} value={v.pan} onChange={(e) => set("pan", e.target.value.toUpperCase().replace(/\s/g, ""))} data-testid="reg-pan-input" />
          </Field>
        </div>
        {mismatch && (
          <div className="flex gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900" data-testid="gst-pan-mismatch-warning">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
            <p>The PAN does not match the PAN inside your GST number. Please check both. You can still submit, and the R9 team will look at it.</p>
          </div>
        )}
      </section>}

      {show(2) && <section className="space-y-5">
        <h2 className="text-base font-bold text-slate-900 md:text-lg">{supplier ? "Batteries you deal in" : "Batteries you buy"}</h2>
        <Field id="materials" label="Choose all that apply" error={errors.materials}>
          <div className="grid gap-2 sm:grid-cols-2">
            {options.battery_types.map((b) => {
              const on = v.materials.includes(b.id);
              return (
                <button type="button" key={b.id} onClick={() => toggleMaterial(b.id)} aria-pressed={on} data-testid={`reg-material-${b.id}`}
                  className={`flex min-h-[52px] items-center gap-3 rounded-lg border px-4 text-left text-base font-medium transition-colors ${on ? "border-emerald-700 bg-emerald-50 text-emerald-900" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}>
                  <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded border ${on ? "border-emerald-700 bg-emerald-700 text-white" : "border-slate-400 bg-white"}`}>
                    {on && <Check className="h-4 w-4" />}
                  </span>
                  {b.label}
                </button>
              );
            })}
          </div>
        </Field>
        {!supplier && (
          <Field id="monthly_volume_value" label="Approximate monthly volume" error={errors.monthly_volume_value || errors.monthly_volume_unit}>
            <div className="flex gap-2">
              <input id="monthly_volume_value" inputMode="decimal" className={`${cls("monthly_volume_value")} flex-1`} value={v.monthly_volume_value} onChange={(e) => set("monthly_volume_value", e.target.value.replace(/[^0-9.]/g, ""))} data-testid="reg-volume-value-input" />
              <select className="r9-input w-32" value={v.monthly_volume_unit} onChange={(e) => set("monthly_volume_unit", e.target.value)} data-testid="reg-volume-unit-select" aria-label="Volume unit">
                {options.volume_units.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}
              </select>
            </div>
          </Field>
        )}
      </section>}

      {formError && <p className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-700" data-testid="form-error">{formError}</p>}
      <div className="flex flex-col gap-3 sm:flex-row">
        {stepped && step < 2
          ? <button key="next" type="button" onClick={next} className="r9-btn r9-btn-primary w-full sm:w-auto" data-testid="reg-next-button">Next</button>
          : (
            <button key="submit" type="submit" disabled={saving} className="r9-btn r9-btn-primary w-full sm:w-auto" data-testid="reg-submit-button">
              {saving && <Loader2 className="h-5 w-5 animate-spin" />} {submitLabel}
            </button>
          )}
        {stepped && step > 0 && <button type="button" onClick={() => { setStep(step - 1); setFormError(""); }} className="r9-btn r9-btn-outline w-full sm:w-auto" data-testid="reg-back-button">Back</button>}
        {onCancel && <button type="button" onClick={onCancel} className="r9-btn r9-btn-outline w-full sm:w-auto" data-testid="reg-cancel-button">Cancel</button>}
      </div>
    </form>
  );
};
