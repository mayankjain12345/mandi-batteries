import axios from "axios";
import { useEffect, useState } from "react";

export const API = `${process.env.REACT_APP_BACKEND_URL}/api`;
const TOKEN_KEY = "r9_token";

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t) => localStorage.setItem(TOKEN_KEY, t);
export const clearToken = () => localStorage.removeItem(TOKEN_KEY);

export const api = axios.create({ baseURL: API });

api.interceptors.request.use((config) => {
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (r) => r,
  (err) => {
    // Only a real "session invalid" answer from R9 signs the user out. Network errors, 5xx and proxy pages never do.
    if (err.response?.status === 401 && typeof err.response.data?.detail === "string" && getToken()) {
      clearToken();
      window.dispatchEvent(new Event("r9-signed-out"));
    }
    return Promise.reject(err);
  },
);

export function errorMessage(err, fallback = "Something went wrong. Please try again.") {
  const detail = err?.response?.data?.detail;
  if (typeof detail === "string") return detail;
  if (detail?.message) return detail.message;
  if (Array.isArray(detail) && detail[0]?.msg) return detail[0].msg;
  if (!err?.response) return "Could not reach R9. Check your internet and try again.";
  return fallback;
}

export const fieldErrors = (err) => err?.response?.data?.detail?.fields || {};

let optionsCache = null;
export function useOptions() {
  const [options, setOptions] = useState(optionsCache);
  useEffect(() => {
    if (optionsCache) return;
    api.get("/meta/options").then((r) => {
      optionsCache = r.data;
      setOptions(r.data);
    });
  }, []);
  return options;
}

export const labelOf = (list, id) => list?.find((x) => x.id === id)?.label || id;

export async function streamPost(path, body, onEvent) {
  const res = await fetch(`${API}${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${getToken()}`, "Content-Type": "application/json" },
    body: JSON.stringify(body || {}),
  });
  if (!res.ok) {
    let detail;
    try {
      detail = (await res.json()).detail;
    } catch (e) {
      detail = null;
    }
    throw new Error(typeof detail === "string" ? detail : detail?.message || "Something went wrong. Please try again.");
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let i;
    while ((i = buffer.indexOf("\n\n")) >= 0) {
      const chunk = buffer.slice(0, i);
      buffer = buffer.slice(i + 2);
      if (chunk.startsWith("data: ")) onEvent(JSON.parse(chunk.slice(6)));
    }
  }
}

export const quantityText = (l) =>
  [l.quantity_units ? `${Number(l.quantity_units).toLocaleString("en-IN")} ${Number(l.quantity_units) === 1 ? "unit" : "units"}` : "",
    l.quantity_weight ? `${Number(l.quantity_weight).toLocaleString("en-IN")} ${l.weight_unit === "tons" && Number(l.quantity_weight) === 1 ? "ton" : l.weight_unit || ""}` : ""].filter(Boolean).join(", ");

export const rupees = (n) => `₹${Number(n).toLocaleString("en-IN")}`;

export const formatDate = (iso) =>
  iso ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
