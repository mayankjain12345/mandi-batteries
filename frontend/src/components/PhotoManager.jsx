import { useRef, useState } from "react";
import { Camera, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api, errorMessage } from "@/lib/api";
import { AuthImage } from "@/components/AuthImage";

export const MAX_PHOTOS = 8;

export async function uploadPhotos(listingId, files, onEach) {
  const ids = [];
  for (const file of files) {
    const form = new FormData();
    form.append("file", file);
    const { data } = await api.post(`/supplier/listings/${listingId}/photos`, form);
    ids.push(data.photo_id);
    onEach?.(data);
  }
  return ids;
}

export const PhotoManager = ({ listingId, photoIds, onChange }) => {
  const input = useRef(null);
  const [busy, setBusy] = useState(false);

  const add = async (e) => {
    const files = [...e.target.files];
    e.target.value = "";
    if (!files.length) return;
    setBusy(true);
    try {
      await uploadPhotos(listingId, files, (d) => onChange(d.photo_ids));
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id) => {
    try {
      const { data } = await api.delete(`/supplier/listings/${listingId}/photos/${id}`);
      onChange(data.photo_ids);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <div data-testid="photo-manager">
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {photoIds.map((id) => (
          <div key={id} className="relative">
            <AuthImage photoId={id} className="aspect-square w-full rounded-lg" />
            <button type="button" onClick={() => remove(id)} className="absolute right-1 top-1 flex h-10 w-10 items-center justify-center rounded-full bg-white/95 text-red-600 shadow" aria-label="Remove photo" data-testid={`photo-remove-${id}`}>
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
        {photoIds.length < MAX_PHOTOS && (
          <button type="button" disabled={busy} onClick={() => input.current.click()} className="flex aspect-square w-full flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-slate-300 bg-white text-sm font-semibold text-slate-600 transition-colors hover:border-emerald-600 hover:text-emerald-700" data-testid="photo-add-button">
            {busy ? <Loader2 className="h-6 w-6 animate-spin" /> : <Camera className="h-6 w-6" />}
            Add photo
          </button>
        )}
      </div>
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={add} data-testid="photo-file-input" />
      <p className="mt-2 text-sm text-slate-500" data-testid="photo-count">{photoIds.length} of {MAX_PHOTOS} photos. At least one is needed. Show only the batteries, not your shop board or phone number.</p>
    </div>
  );
};
