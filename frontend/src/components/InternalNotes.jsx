import { useEffect, useState } from "react";
import { Loader2, Lock } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage, formatDate } from "@/lib/api";

// Admin-only notes for a request, requirement or listing. Never sent to suppliers or buyers.
export const InternalNotes = ({ entityType, entityId }) => {
  const [notes, setNotes] = useState(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api.get("/admin/notes", { params: { entity_type: entityType, entity_id: entityId } }).then((r) => setNotes(r.data)).catch((e) => setError(errorMessage(e)));
  }, [entityType, entityId]);

  const add = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { data } = await api.post("/admin/notes", { entity_type: entityType, entity_id: entityId, text: text.trim() });
      setNotes((n) => [data, ...(n || [])]);
      setText("");
      toast.success("Note added.");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="r9-card p-5 sm:p-6" data-testid="internal-notes">
      <h2 className="flex items-center gap-2 text-base font-bold text-slate-900 md:text-lg"><Lock className="h-4 w-4" /> Internal notes</h2>
      <p className="mt-1 text-sm text-slate-500">Only the R9 team can see these.</p>
      <form onSubmit={add} className="mt-4">
        <textarea rows={3} className="r9-input py-3" placeholder="Write a note" value={text} onChange={(e) => setText(e.target.value)} data-testid="internal-note-input" aria-label="Internal note" />
        <button type="submit" disabled={busy || !text.trim()} className="r9-btn r9-btn-dark mt-2 w-full" data-testid="internal-note-submit-button">{busy && <Loader2 className="h-5 w-5 animate-spin" />} Add note</button>
      </form>
      {error && <p className="mt-3 text-sm font-medium text-red-600" data-testid="internal-notes-error">{error}</p>}
      {!notes && !error && <Loader2 className="mx-auto mt-4 h-5 w-5 animate-spin text-emerald-700" />}
      {notes && (
        <ul className="mt-5 space-y-4" data-testid="internal-notes-list">
          {notes.length === 0 && <li className="text-sm text-slate-500" data-testid="internal-notes-empty">No notes yet.</li>}
          {notes.map((n) => (
            <li key={n.id} className="rounded-lg bg-slate-50 p-3" data-testid={`internal-note-${n.id}`}>
              <p className="whitespace-pre-wrap break-words text-sm text-slate-900">{n.text}</p>
              <p className="mt-1 text-xs text-slate-500">{n.author_email} · {formatDate(n.created_at)}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};
