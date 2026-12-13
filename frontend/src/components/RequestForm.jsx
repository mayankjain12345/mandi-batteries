import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage, fieldErrors } from "@/lib/api";
import { DeliveryFields, EMPTY_DELIVERY, Err, Label } from "@/components/DeliveryFields";

export const RequestForm = ({ lotId, onCancel }) => {
  const navigate = useNavigate();
  const [v, setV] = useState({ ...EMPTY_DELIVERY, quantity_units: "", quantity_weight: "", weight_unit: "kg" });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const set = (k, val) => { setV((p) => ({ ...p, [k]: val })); setErrors((p) => ({ ...p, [k]: undefined, quantity: undefined })); setFormError(""); };
  const num = (s) => s.replace(/[^0-9.]/g, "");

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setFormError("");
    try {
      const { data } = await api.post("/buyer/requests", {
        ...v, lot_id: lotId, needed_by: v.needed_by || null,
        quantity_units: v.quantity_units ? Number(v.quantity_units) : null, quantity_weight: v.quantity_weight ? Number(v.quantity_weight) : null,
      });
      toast.success(`Request ${data.request_id} sent to R9.`);
      navigate(`/buyer/requests/${data.id}`);
    } catch (err) {
      setErrors(fieldErrors(err));
      setFormError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="mt-4 space-y-5 rounded-xl border border-slate-200 bg-white p-4 sm:p-5" data-testid="request-form">
      <div>
        <h2 className="text-lg font-bold text-slate-900">Ask R9 for this lot</h2>
        <p className="mt-1 text-sm text-slate-600">Your request goes to the R9 team only. You can ask for more than this lot has; R9 can combine lots.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <Label>Quantity in units</Label>
          <input className="r9-input" inputMode="decimal" placeholder="e.g. 100" value={v.quantity_units} onChange={(e) => set("quantity_units", num(e.target.value))} data-testid="request-units-input" />
          <Err id="quantity_units" errors={errors} />
        </div>
        <div>
          <Label>Or quantity by weight</Label>
          <div className="flex gap-2">
            <input className="r9-input flex-1" inputMode="decimal" placeholder="e.g. 2" value={v.quantity_weight} onChange={(e) => set("quantity_weight", num(e.target.value))} data-testid="request-weight-input" />
            <select className="r9-input w-28" value={v.weight_unit} onChange={(e) => set("weight_unit", e.target.value)} aria-label="Weight unit" data-testid="request-weight-unit-select"><option value="kg">kg</option><option value="tons">tons</option></select>
          </div>
          <Err id="quantity_weight" errors={errors} />
        </div>
      </div>
      <Err id="quantity" errors={errors} />
      <DeliveryFields v={v} set={set} errors={errors} notesHint="Anything R9 should know, e.g. loading time, vehicle size" />
      {formError && <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-700" data-testid="form-error">{formError}</p>}
      <div className="flex flex-col gap-3 sm:flex-row">
        <button type="submit" disabled={saving} className="r9-btn r9-btn-primary w-full sm:w-auto" data-testid="request-submit-button">{saving && <Loader2 className="h-5 w-5 animate-spin" />} Send request to R9</button>
        <button type="button" onClick={onCancel} className="r9-btn r9-btn-outline w-full sm:w-auto" data-testid="request-cancel-button">Not now</button>
      </div>
    </form>
  );
};
