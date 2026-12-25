import { api } from "./api.js";

export const start = (currency) => api(`/start?currency=${encodeURIComponent(currency || "")}`);
export const readLink = (url) => api("/read", { method: "POST", body: { url } });
export const addCategory = (name) => api("/categories", { method: "POST", body: { name } }).then((c) => ({ id: c._id, name: c.name || name }));
export const addProduct = (product) => api("/products", { method: "POST", body: product });

// Names are limited to 100 characters, and shops love long ones. Cut at a word.
export function shortName(name) {
    const s = String(name || "").trim();
    if (s.length <= 100) return s;
    const cut = s.slice(0, 101);
    return cut.slice(0, Math.max(cut.lastIndexOf(" "), 60)).replace(/[\s,;:|(-]+$/, "");
}
