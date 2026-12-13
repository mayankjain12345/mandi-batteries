import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Camera, CheckCircle2, FileText, Loader2, RotateCw, Send, X } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage, quantityText, streamPost } from "@/lib/api";
import { AuthImage } from "@/components/AuthImage";
import { MAX_PHOTOS, uploadPhotos } from "@/components/PhotoManager";

const Bubble = ({ m }) => {
  const mine = m.role === "user";
  return (
    <div className={`flex ${mine ? "justify-end" : "justify-start"}`} data-testid={`chat-message-${m.role}`}>
      <div className={`max-w-[85%] rounded-2xl px-4 py-3 text-base leading-relaxed ${mine ? "rounded-br-md bg-emerald-700 text-white" : "rounded-bl-md border border-[#E2E8DF] bg-white text-slate-900"}`}>
        {m.photo_ids?.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {m.photo_ids.map((id) => <AuthImage key={id} photoId={id} className="h-20 w-20 rounded-lg" />)}
          </div>
        )}
        {m.text && <p className="whitespace-pre-wrap break-words">{m.text}</p>}
      </div>
    </div>
  );
};

export default function AddStockChat() {
  const params = useParams();
  const [listingId, setListingId] = useState(params.id || null);
  const [listing, setListing] = useState(null);
  const [messages, setMessages] = useState([]);
  const [streaming, setStreaming] = useState(null);
  const [busy, setBusy] = useState(false);
  const [needsRetry, setNeedsRetry] = useState(false);
  const [error, setError] = useState("");
  const [text, setText] = useState("");
  const [pendingPhotos, setPendingPhotos] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [loading, setLoading] = useState(!!params.id);
  const fileInput = useRef(null);
  const end = useRef(null);
  const idRef = useRef(params.id || null);

  useEffect(() => {
    if (!params.id) return;
    api.get(`/supplier/listings/${params.id}/conversation`).then(({ data }) => {
      setMessages(data.messages);
      setListing(data.listing);
      setNeedsRetry(data.needs_retry);
    }).catch((e) => setError(errorMessage(e))).finally(() => setLoading(false));
  }, [params.id]);

  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [messages, streaming, pendingPhotos, needsRetry, busy, listing?.card_ready]);

  const ensureListing = async () => {
    if (idRef.current) return idRef.current;
    const { data } = await api.post("/supplier/listings");
    idRef.current = data.id;
    setListingId(data.id);
    setListing(data);
    window.history.replaceState(null, "", `/supplier/listings/${data.id}/chat`);
    return data.id;
  };

  const run = async (path, body) => {
    setBusy(true);
    setError("");
    setNeedsRetry(false);
    setStreaming("");
    let failed = "";
    try {
      await streamPost(path, body, (ev) => {
        if (ev.type === "delta") setStreaming((s) => (s || "") + ev.text);
        else if (ev.type === "listing") setListing(ev.listing);
        else if (ev.type === "done") {
          setMessages((m) => [...m, ev.message]);
          setListing(ev.listing);
        } else if (ev.type === "error") failed = ev.message;
      });
    } catch (e) {
      failed = e.message === "Failed to fetch" ? "Could not reach R9. Check your internet. What you already told us is saved." : e.message;
    }
    setStreaming(null);
    setBusy(false);
    if (failed) {
      setError(failed);
      setNeedsRetry(true);
    }
  };

  const send = async (e) => {
    e?.preventDefault();
    const body = { text: text.trim(), photo_ids: pendingPhotos };
    if (busy || uploading || (!body.text && !body.photo_ids.length)) return;
    let id;
    try {
      id = await ensureListing();
    } catch (err) {
      setError(errorMessage(err));
      return;
    }
    setMessages((m) => [...m, { id: `local-${Date.now()}`, role: "user", text: body.text, photo_ids: body.photo_ids }]);
    setText("");
    setPendingPhotos([]);
    await run(`/supplier/listings/${id}/assistant/message`, body);
  };

  const attach = async (e) => {
    const files = [...e.target.files];
    e.target.value = "";
    if (!files.length) return;
    setUploading(true);
    try {
      const id = await ensureListing();
      await uploadPhotos(id, files, (d) => {
        setPendingPhotos((p) => [...p, d.photo_id]);
        setListing((l) => (l ? { ...l, photo_ids: d.photo_ids } : l));
      });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setUploading(false);
    }
  };

  const dropPending = async (id) => {
    try {
      const { data } = await api.delete(`/supplier/listings/${listingId}/photos/${id}`);
      setPendingPhotos((p) => p.filter((x) => x !== id));
      setListing((l) => ({ ...l, photo_ids: data.photo_ids }));
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  if (loading) return <Loader2 className="mx-auto mt-20 h-8 w-8 animate-spin text-emerald-700" />;
  const closed = listing && listing.status !== "draft";
  const photoCount = listing?.photo_ids.length || 0;

  return (
    <div className="mx-auto flex max-w-2xl flex-col" data-testid="add-stock-chat-page">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight text-[#132A1C]">Add stock</h1>
          {listing && <p className="mt-1 font-mono text-sm font-semibold text-emerald-700" data-testid="chat-lot-id">{listing.lot_id}</p>}
        </div>
        {listingId && (
          <Link to={`/supplier/listings/${listingId}/edit`} className="flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-700" data-testid="chat-open-form-link">
            <FileText className="h-4 w-4" /> Open form
          </Link>
        )}
      </div>

      <div className="mt-6 flex-1 space-y-3" data-testid="chat-messages">
        {messages.length === 0 && !busy && (
          <div className="r9-card p-5 text-base text-slate-700" data-testid="chat-empty-hint">
            <p className="font-semibold text-slate-900">Tell us what batteries you have.</p>
            <p className="mt-1">Write in English, हिंदी or Hinglish. The R9 assistant will ask a few short questions, one at a time, and build your listing. You can add photos with the camera button.</p>
          </div>
        )}
        {messages.map((m) => <Bubble key={m.id} m={m} />)}
        {streaming !== null && (streaming
          ? <Bubble m={{ role: "assistant", text: streaming }} />
          : <div className="flex justify-start" data-testid="chat-typing"><div className="rounded-2xl rounded-bl-md border border-[#E2E8DF] bg-white px-4 py-3"><Loader2 className="h-5 w-5 animate-spin text-emerald-700" /></div></div>)}
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800" data-testid="chat-error">
            <p>{error}</p>
            {needsRetry && listingId && !closed && (
              <button onClick={() => run(`/supplier/listings/${listingId}/assistant/retry`)} disabled={busy} className="r9-btn r9-btn-outline mt-3 min-h-[44px] px-4 text-sm" data-testid="chat-retry-button"><RotateCw className="h-4 w-4" /> Retry</button>
            )}
          </div>
        )}
        {!error && needsRetry && !busy && !closed && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900" data-testid="chat-resume-retry">
            <p>The assistant has not replied to your last message yet.</p>
            <button onClick={() => run(`/supplier/listings/${listingId}/assistant/retry`)} className="r9-btn r9-btn-outline mt-3 min-h-[44px] px-4 text-sm" data-testid="chat-retry-button"><RotateCw className="h-4 w-4" /> Get reply</button>
          </div>
        )}
        {listing?.card_ready && !busy && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5" data-testid="chat-card-ready">
            <p className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-emerald-800"><CheckCircle2 className="h-4 w-4" /> Listing card ready</p>
            <p className="mt-2 break-words text-lg font-bold text-slate-900" data-testid="chat-card-title">{listing.title}</p>
            <p className="mt-1 text-sm text-slate-600">{[quantityText(listing), `${photoCount} ${photoCount === 1 ? "photo" : "photos"}`].filter(Boolean).join(" · ")}</p>
            {photoCount > 0 && (
              <div className="mt-3 flex flex-wrap gap-2" data-testid="chat-card-photos">
                {listing.photo_ids.map((id) => <AuthImage key={id} photoId={id} className="h-16 w-16 rounded-lg border border-emerald-200" />)}
              </div>
            )}
            {photoCount === 0 && <p className="mt-2 text-sm font-medium text-amber-800" data-testid="chat-card-photo-warning">Add at least one photo before you submit.</p>}
            <Link to={`/supplier/listings/${listingId}/edit`} className="r9-btn r9-btn-primary mt-4 w-full sm:w-auto" data-testid="chat-review-submit-button">Review and submit</Link>
          </div>
        )}
        <div ref={end} className="h-px scroll-mb-40" />
      </div>

      {closed ? (
        <p className="r9-card mt-6 p-4 text-sm text-slate-600" data-testid="chat-closed-note">This listing has been submitted. <Link to={`/supplier/listings/${listingId}`} className="font-semibold text-emerald-700 underline">Open the listing</Link> to see it or make changes.</p>
      ) : (
        <form onSubmit={send} className="sticky bottom-[72px] z-30 mt-4 rounded-2xl border border-[#E2E8DF] bg-white p-2 shadow-lg md:bottom-4" data-testid="chat-composer">
          {(pendingPhotos.length > 0 || uploading) && (
            <div className="flex flex-wrap gap-2 px-1 pb-2" data-testid="chat-pending-photos">
              {pendingPhotos.map((id) => (
                <div key={id} className="relative">
                  <AuthImage photoId={id} className="h-16 w-16 rounded-lg" />
                  <button type="button" onClick={() => dropPending(id)} className="absolute -right-1.5 -top-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-slate-900 text-white" aria-label="Remove photo" data-testid={`chat-pending-remove-${id}`}><X className="h-3.5 w-3.5" /></button>
                </div>
              ))}
              {uploading && <div className="flex h-16 w-16 items-center justify-center rounded-lg bg-slate-100"><Loader2 className="h-5 w-5 animate-spin text-emerald-700" /></div>}
            </div>
          )}
          <div className="flex items-end gap-2">
            <button type="button" disabled={uploading || photoCount >= MAX_PHOTOS} onClick={() => fileInput.current.click()} className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-xl border border-slate-300 text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50" aria-label="Add photos" data-testid="chat-photo-button">
              <Camera className="h-6 w-6" />
            </button>
            <input ref={fileInput} type="file" accept="image/*" multiple hidden onChange={attach} data-testid="chat-file-input" />
            <textarea rows={1} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) send(e); }} placeholder="Type your message" className="max-h-32 min-h-[52px] flex-1 resize-none rounded-xl border border-slate-300 px-4 py-3 text-base focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600" data-testid="chat-text-input" aria-label="Message" />
            <button type="submit" disabled={busy || uploading || (!text.trim() && !pendingPhotos.length)} className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-xl bg-emerald-700 text-white transition-colors hover:bg-emerald-800 disabled:opacity-50" aria-label="Send" data-testid="chat-send-button">
              {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
