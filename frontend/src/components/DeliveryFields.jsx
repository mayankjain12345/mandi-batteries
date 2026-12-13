import { useOptions } from "@/lib/api";

export const EMPTY_DELIVERY = { delivery_same_as_registered: true, delivery_address: "", delivery_city: "", delivery_state: "", delivery_pincode: "", timeline: "", needed_by: "", notes: "" };

export const Err = ({ id, errors }) => (errors[id] ? <p className="mt-1.5 text-sm font-medium text-red-600" data-testid={`error-${id}`}>{errors[id]}</p> : null);

export const Label = ({ children }) => <span className="mb-1.5 block text-sm font-semibold text-slate-800">{children}</span>;

export const Choice = ({ on, onClick, children, testId }) => (
  <button type="button" onClick={onClick} aria-pressed={on} data-testid={testId}
    className={`min-h-[52px] rounded-lg border px-3 text-base font-semibold transition-colors ${on ? "border-emerald-700 bg-emerald-700 text-white" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}>
    {children}
  </button>
);

// Delivery place, timeline and notes: shared by "request this lot" and "post a requirement".
export const DeliveryFields = ({ v, set, errors, notesHint }) => {
  const options = useOptions();
  const today = new Date().toISOString().slice(0, 10);
  return (
    <>
      <div>
        <Label>Deliver to</Label>
        <div className="grid grid-cols-2 gap-2">
          <Choice on={v.delivery_same_as_registered} onClick={() => set("delivery_same_as_registered", true)} testId="delivery-registered">My registered location</Choice>
          <Choice on={!v.delivery_same_as_registered} onClick={() => set("delivery_same_as_registered", false)} testId="delivery-other">Another address</Choice>
        </div>
      </div>
      {!v.delivery_same_as_registered && (
        <div className="space-y-4 rounded-lg border border-slate-200 bg-slate-50 p-4" data-testid="delivery-other-fields">
          <div>
            <Label>Address</Label>
            <textarea rows={2} className="r9-input py-3" value={v.delivery_address} onChange={(e) => set("delivery_address", e.target.value)} data-testid="delivery-address-input" />
            <Err id="delivery_address" errors={errors} />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div><Label>City</Label><input className="r9-input" value={v.delivery_city} onChange={(e) => set("delivery_city", e.target.value)} data-testid="delivery-city-input" /><Err id="delivery_city" errors={errors} /></div>
            <div>
              <Label>State</Label>
              <select className="r9-input" value={v.delivery_state} onChange={(e) => set("delivery_state", e.target.value)} data-testid="delivery-state-select">
                <option value="">Choose state</option>
                {(options?.states || []).map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <Err id="delivery_state" errors={errors} />
            </div>
            <div><Label>Pincode</Label><input className="r9-input" inputMode="numeric" maxLength={6} value={v.delivery_pincode} onChange={(e) => set("delivery_pincode", e.target.value.replace(/\D/g, ""))} data-testid="delivery-pincode-input" /><Err id="delivery_pincode" errors={errors} /></div>
          </div>
        </div>
      )}
      <div>
        <Label>When do you need it?</Label>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {(options?.timelines || []).map((t) => <Choice key={t.id} on={v.timeline === t.id} onClick={() => set("timeline", t.id)} testId={`timeline-${t.id}`}>{t.label}</Choice>)}
        </div>
        <Err id="timeline" errors={errors} />
        {v.timeline === "by_date" && (
          <div className="mt-3">
            <input type="date" min={today} className="r9-input" value={v.needed_by} onChange={(e) => set("needed_by", e.target.value)} data-testid="needed-by-input" />
            <Err id="needed_by" errors={errors} />
          </div>
        )}
      </div>
      <div>
        <Label>Notes for R9 (optional)</Label>
        <textarea rows={3} className="r9-input py-3" placeholder={notesHint} value={v.notes} onChange={(e) => set("notes", e.target.value)} data-testid="notes-input" />
      </div>
    </>
  );
};

export const deliveryText = (d) => `${d.address}, ${d.city}, ${d.state} ${d.pincode}${d.same_as_registered ? " (registered location)" : ""}`;

export const timelineText = (options, r) =>
  r.timeline === "by_date" && r.needed_by ? `By ${new Date(r.needed_by).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}` : options?.timelines?.find((t) => t.id === r.timeline)?.label || r.timeline;
