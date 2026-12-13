import { useState } from "react";
import { Loader2, Lock, Plus, X } from "lucide-react";
import { errorMessage, fieldErrors, useOptions } from "@/lib/api";

const toValues = (l) => {
  const p = l.private.pickup;
  return {
    battery_type: l.battery_type || "", brand: l.brand, quantity_units: l.quantity_units ?? "", quantity_weight: l.quantity_weight ?? "",
    weight_unit: l.weight_unit || "kg", voltage: l.voltage, capacity: l.capacity, condition: l.condition || "", collection_note: l.collection_note,
    title: l.title, extra_specifications: l.extra_specifications, recoverable_materials: l.recoverable_materials,
    suitable_recycler: l.suitable_recycler, safety_notes: l.safety_notes.join("\n"),
    pickup_same: p.same_as_registered, pickup_address: p.same_as_registered ? "" : p.address, pickup_city: p.same_as_registered ? "" : p.city,
    pickup_state: p.same_as_registered ? "" : p.state, pickup_pincode: p.same_as_registered ? "" : p.pincode,
    expected_price_amount: l.private.expected_price?.amount ?? "", expected_price_basis: l.private.expected_price?.basis || "per_kg",
    indicative_min: l.indicative_price?.min ?? "", indicative_max: l.indicative_price?.max ?? "", indicative_basis: l.indicative_price?.basis || "per_kg",
  };
};

const num = (v) => (v === "" || v === null ? null : Number(v));

const toPayload = (v, admin) => ({
  battery_type: v.battery_type || null, brand: v.brand, quantity_units: num(v.quantity_units), quantity_weight: num(v.quantity_weight),
  weight_unit: v.weight_unit, voltage: v.voltage, capacity: v.capacity, condition: v.condition || null, collection_note: v.collection_note,
  title: v.title, extra_specifications: v.extra_specifications, recoverable_materials: v.recoverable_materials,
  suitable_recycler: v.suitable_recycler, safety_notes: v.safety_notes.split("\n").map((s) => s.trim()).filter(Boolean),
  ...(v.pickup_same ? { pickup_same_as_registered: true } : {
    pickup_same_as_registered: false, pickup_address: v.pickup_address, pickup_city: v.pickup_city, pickup_state: v.pickup_state, pickup_pincode: v.pickup_pincode,
  }),
  expected_price_amount: num(v.expected_price_amount), expected_price_basis: v.expected_price_basis,
  ...(admin ? { indicative_min: num(v.indicative_min), indicative_max: num(v.indicative_max), indicative_basis: v.indicative_basis } : {}),
});

const Field = ({ id, label, error, hint, children }) => (
  <div>
    <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-slate-800">{label}</label>
    {children}
    {hint && !error && <p className="mt-1.5 text-sm text-slate-500">{hint}</p>}
    {error && <p className="mt-1.5 text-sm font-medium text-red-600" data-testid={`error-${id}`}>{error}</p>}
  </div>
);

const Rows = ({ rows, keys, placeholders, onChange, addLabel, testId }) => (
  <div className="space-y-2" data-testid={testId}>
    {rows.map((r, i) => (
      <div key={i} className="flex gap-2">
        <div className="grid flex-1 gap-2 sm:grid-cols-5">
          <input className="r9-input sm:col-span-2" placeholder={placeholders[0]} value={r[keys[0]]} onChange={(e) => onChange(rows.map((x, j) => (j === i ? { ...x, [keys[0]]: e.target.value } : x)))} data-testid={`${testId}-${i}-${keys[0]}`} aria-label={placeholders[0]} />
          <input className="r9-input sm:col-span-3" placeholder={placeholders[1]} value={r[keys[1]]} onChange={(e) => onChange(rows.map((x, j) => (j === i ? { ...x, [keys[1]]: e.target.value } : x)))} data-testid={`${testId}-${i}-${keys[1]}`} aria-label={placeholders[1]} />
        </div>
        <button type="button" onClick={() => onChange(rows.filter((_, j) => j !== i))} className="flex h-[52px] w-11 shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-500 hover:text-red-600" aria-label="Remove row" data-testid={`${testId}-${i}-remove`}><X className="h-4 w-4" /></button>
      </div>
    ))}
    <button type="button" onClick={() => onChange([...rows, { [keys[0]]: "", [keys[1]]: "" }])} className="flex min-h-[44px] items-center gap-1 text-sm font-semibold text-emerald-700" data-testid={`${testId}-add`}><Plus className="h-4 w-4" /> {addLabel}</button>
  </div>
);

export const ListingForm = ({ listing, admin = false, actions, onCancel, notice }) => {
  const options = useOptions();
  const [v, setV] = useState(() => toValues(listing));
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [busy, setBusy] = useState("");
  const set = (k, val) => {
    setV((p) => ({ ...p, [k]: val }));
    setErrors((p) => ({ ...p, [k]: undefined }));
  };
  const cls = (k) => `r9-input ${errors[k] ? "r9-input-error" : ""}`;
  const text = (k, extra = {}) => ({ id: k, className: cls(k), value: v[k], onChange: (e) => set(k, e.target.value), "data-testid": `listing-${k.replace(/_/g, "-")}-input`, ...extra });
  const number = (k) => text(k, { inputMode: "decimal", onChange: (e) => set(k, e.target.value.replace(/[^0-9.]/g, "")) });

  const run = async (action) => {
    setFormError("");
    setErrors({});
    setBusy(action.id);
    try {
      await action.run(toPayload(v, admin));
    } catch (err) {
      setErrors(fieldErrors(err));
      setFormError(errorMessage(err));
    } finally {
      setBusy("");
    }
  };

  if (!options) return <Loader2 className="mx-auto my-10 h-6 w-6 animate-spin text-emerald-700" />;
  const select = (k, list, placeholder) => (
    <select id={k} className={cls(k)} value={v[k]} onChange={(e) => set(k, e.target.value)} data-testid={`listing-${k.replace(/_/g, "-")}-select`}>
      {placeholder && <option value="">{placeholder}</option>}
      {list.map((o) => <option key={o.id || o} value={o.id || o}>{o.label || o}</option>)}
    </select>
  );

  return (
    <form onSubmit={(e) => e.preventDefault()} noValidate className="space-y-8" data-testid="listing-form">
      {notice}
      <section className="space-y-5">
        <h2 className="text-base font-bold text-slate-900 md:text-lg">Batteries</h2>
        <Field id="title" label="Title" error={errors.title} hint="A short line buyers will read first. Do not put your name, place or price here."><input {...text("title", { maxLength: 140 })} /></Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field id="battery_type" label="Battery type" error={errors.battery_type}>{select("battery_type", options.battery_types, "Choose type")}</Field>
          <Field id="condition" label="Condition" error={errors.condition}>{select("condition", options.conditions, "Choose condition")}</Field>
          <Field id="brand" label="Brand / OEM (optional)" error={errors.brand}><input {...text("brand")} /></Field>
          <Field id="quantity_units" label="Number of units" error={errors.quantity_units} hint="Give units, weight, or both."><input {...number("quantity_units")} /></Field>
          <Field id="quantity_weight" label="Total weight" error={errors.quantity_weight || errors.weight_unit}>
            <div className="flex gap-2">
              <input {...number("quantity_weight")} className={`${cls("quantity_weight")} flex-1`} />
              <select className="r9-input w-28" value={v.weight_unit} onChange={(e) => set("weight_unit", e.target.value)} data-testid="listing-weight-unit-select" aria-label="Weight unit">
                {options.weight_units.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}
              </select>
            </div>
          </Field>
          <Field id="voltage" label="Voltage (optional)" error={errors.voltage}><input {...text("voltage", { placeholder: "e.g. 12 V" })} /></Field>
          <Field id="capacity" label="Capacity (optional)" error={errors.capacity}><input {...text("capacity", { placeholder: "e.g. 150 Ah" })} /></Field>
        </div>
        <Field id="collection_note" label="How it was collected (optional)" error={errors.collection_note}><input {...text("collection_note", { maxLength: 300 })} /></Field>
      </section>

      <section className="space-y-5">
        <h2 className="text-base font-bold text-slate-900 md:text-lg">Listing card details</h2>
        <Field id="extra_specifications" label="Extra specification rows (optional)">
          <Rows rows={v.extra_specifications} keys={["label", "value"]} placeholders={["Label", "Value"]} onChange={(r) => set("extra_specifications", r)} addLabel="Add a row" testId="spec-rows" />
        </Field>
        <Field id="recoverable_materials" label="What can be recovered" hint="Leave empty and R9 fills this in for the battery type.">
          <Rows rows={v.recoverable_materials} keys={["material", "note"]} placeholders={["Material", "Note"]} onChange={(r) => set("recoverable_materials", r)} addLabel="Add a material" testId="recoverable-rows" />
        </Field>
        <Field id="suitable_recycler" label="Suitable recycler" hint="Leave empty and R9 fills this in."><textarea {...text("suitable_recycler")} rows={2} className={`${cls("suitable_recycler")} py-3`} /></Field>
        <Field id="safety_notes" label="Handling and safety notes" hint="One note per line. Leave empty and R9 fills this in."><textarea {...text("safety_notes")} rows={4} className={`${cls("safety_notes")} py-3`} /></Field>
      </section>

      <section className="space-y-5 rounded-xl border border-amber-200 bg-amber-50/60 p-4 sm:p-5">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900 md:text-lg"><Lock className="h-4 w-4 text-amber-700" /> Private details</h2>
        <p className="text-sm text-slate-600">Only {admin ? "the supplier and the R9 team" : "you and the R9 team"} can see these. Buyers never see them.</p>
        <Field id="pickup" label="Pickup location">
          <div className="grid grid-cols-2 gap-2">
            {[[true, "Registered address"], [false, "Another address"]].map(([val, label]) => (
              <button type="button" key={label} onClick={() => set("pickup_same", val)} aria-pressed={v.pickup_same === val} data-testid={`listing-pickup-${val ? "registered" : "other"}`}
                className={`min-h-[52px] rounded-lg border px-3 text-base font-semibold transition-colors ${v.pickup_same === val ? "border-emerald-700 bg-emerald-700 text-white" : "border-slate-300 bg-white text-slate-700"}`}>{label}</button>
            ))}
          </div>
        </Field>
        {!v.pickup_same && (
          <>
            <Field id="pickup_address" label="Pickup address" error={errors.pickup_address}><textarea {...text("pickup_address")} rows={2} className={`${cls("pickup_address")} py-3`} /></Field>
            <div className="grid gap-5 sm:grid-cols-3">
              <Field id="pickup_city" label="City" error={errors.pickup_city}><input {...text("pickup_city")} /></Field>
              <Field id="pickup_state" label="State" error={errors.pickup_state}>{select("pickup_state", options.states, "Choose state")}</Field>
              <Field id="pickup_pincode" label="Pincode" error={errors.pickup_pincode}><input {...text("pickup_pincode", { inputMode: "numeric", maxLength: 6, onChange: (e) => set("pickup_pincode", e.target.value.replace(/\D/g, "")) })} /></Field>
            </div>
          </>
        )}
        <Field id="expected_price_amount" label="Expected price in rupees (optional)" error={errors.expected_price_amount || errors.expected_price_basis}>
          <div className="flex gap-2">
            <input {...number("expected_price_amount")} className={`${cls("expected_price_amount")} flex-1`} />
            <select className="r9-input w-40" value={v.expected_price_basis} onChange={(e) => set("expected_price_basis", e.target.value)} data-testid="listing-expected-price-basis-select" aria-label="Price basis">
              {options.expected_price_bases.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}
            </select>
          </div>
        </Field>
      </section>

      {admin && (
        <section className="space-y-5 rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 sm:p-5">
          <h2 className="text-base font-bold text-slate-900 md:text-lg">Indicative price range (set by R9)</h2>
          <p className="text-sm text-slate-600">This is the range buyers will see later. The supplier does not see or set it.</p>
          <Field id="indicative_min" label="Range in rupees" error={errors.indicative_min || errors.indicative_max || errors.indicative_basis}>
            <div className="flex flex-wrap gap-2">
              <input {...number("indicative_min")} placeholder="Min" className={`${cls("indicative_min")} min-w-0 flex-1`} aria-label="Minimum" />
              <input {...number("indicative_max")} placeholder="Max" className={`${cls("indicative_max")} min-w-0 flex-1`} aria-label="Maximum" />
              <select className="r9-input w-full sm:w-36" value={v.indicative_basis} onChange={(e) => set("indicative_basis", e.target.value)} data-testid="listing-indicative-basis-select" aria-label="Range basis">
                {options.range_price_bases.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}
              </select>
            </div>
          </Field>
        </section>
      )}

      {formError && <p className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-700" data-testid="form-error">{formError}</p>}
      <div className="flex flex-col gap-3 sm:flex-row">
        {actions.map((a) => (
          <button key={a.id} type="button" disabled={!!busy} onClick={() => run(a)} className={`r9-btn w-full sm:w-auto ${a.primary ? "r9-btn-primary" : "r9-btn-outline"}`} data-testid={`listing-${a.id}-button`}>
            {busy === a.id && <Loader2 className="h-5 w-5 animate-spin" />} {a.label}
          </button>
        ))}
        {onCancel && <button type="button" onClick={onCancel} className="r9-btn r9-btn-outline w-full sm:w-auto" data-testid="listing-cancel-button">Cancel</button>}
      </div>
    </form>
  );
};
