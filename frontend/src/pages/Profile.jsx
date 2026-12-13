import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { AlertTriangle, Loader2, Pencil } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { OrgForm, toFormValues } from "@/components/OrgForm";
import { OrgDetails } from "@/components/OrgDetails";
import { StatusBadge } from "@/components/StatusBadge";

export default function Profile({ kind }) {
  const { refresh } = useAuth();
  const [params, setParams] = useSearchParams();
  const editing = params.get("edit") === "1";
  const [org, setOrg] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api.get(`/${kind}/organisation`).then((r) => setOrg(r.data)).catch((e) => setError(errorMessage(e)));
  }, [kind]);

  if (error) return <p className="text-red-600" data-testid="profile-error">{error}</p>;
  if (!org) return <Loader2 className="mx-auto mt-20 h-8 w-8 animate-spin text-emerald-700" />;

  const setEditing = (on) => setParams(on ? { edit: "1" } : {}, { replace: true });

  const save = async (payload) => {
    const { data } = await api.put(`/${kind}/organisation`, payload);
    const wentPending = data.status === "pending" && org.status !== "pending";
    setOrg(data);
    await refresh();
    setEditing(false);
    toast.success(wentPending ? "Saved. Your details have been sent to the R9 team for verification." : "Your details have been saved.");
  };

  return (
    <div className="mx-auto max-w-2xl" data-testid={`${kind}-profile-page`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="r9-label">My details</p>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-[#132A1C]">{org.name}</h1>
        </div>
        <StatusBadge status={org.status} testId="profile-status-badge" />
      </div>

      {!org.checks.pan_matches_gstin && (
        <div className="mt-6 flex gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900" data-testid="profile-mismatch-flag">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <p>The PAN does not match the PAN inside your GST number. Please check both.</p>
        </div>
      )}

      <div className="r9-card mt-6 p-5 sm:p-8">
        {editing ? (
          <>
            <div className="mb-6 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900" data-testid="profile-edit-notice">
              {org.status === "rejected"
                ? "When you save, your details go back to the R9 team for verification."
                : kind === "buyer"
                  ? "If you change your GST number, PAN, address or pincode, your account goes back to the R9 team for verification."
                  : "If you change your GST number or PAN, your account goes back to the R9 team for verification."}
            </div>
            <OrgForm kind={kind} email={org.email} initial={toFormValues(org)} submitLabel={org.status === "rejected" ? "Save and resubmit" : "Save changes"} onSubmit={save} onCancel={() => setEditing(false)} />
          </>
        ) : (
          <>
            <OrgDetails org={org} />
            <button onClick={() => setEditing(true)} className="r9-btn r9-btn-primary mt-6 w-full sm:w-auto" data-testid="profile-edit-button">
              <Pencil className="h-4 w-4" /> Edit details
            </button>
          </>
        )}
      </div>
    </div>
  );
}
