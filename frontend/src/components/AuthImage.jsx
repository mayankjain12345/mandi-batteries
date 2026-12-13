import { useEffect, useState } from "react";
import { ImageOff, Loader2 } from "lucide-react";
import { api } from "@/lib/api";

const cache = new Map();

const load = (id) => {
  if (!cache.has(id)) {
    cache.set(id, api.get(`/photos/${id}`, { responseType: "blob" }).then((r) => URL.createObjectURL(r.data)).catch((e) => {
      cache.delete(id);
      throw e;
    }));
  }
  return cache.get(id);
};

export const AuthImage = ({ photoId, alt = "Battery photo", className = "" }) => {
  const [src, setSrc] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    setSrc(null);
    setFailed(false);
    load(photoId).then((u) => live && setSrc(u)).catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [photoId]);
  if (failed) return <div className={`flex items-center justify-center bg-slate-100 text-slate-400 ${className}`} data-testid={`photo-failed-${photoId}`}><ImageOff className="h-5 w-5" /></div>;
  if (!src) return <div className={`flex items-center justify-center bg-slate-100 text-slate-400 ${className}`}><Loader2 className="h-5 w-5 animate-spin" /></div>;
  return <img src={src} alt={alt} className={`object-cover ${className}`} data-testid={`photo-${photoId}`} />;
};
