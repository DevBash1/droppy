import { callSalesiveApi } from "../salesive.js";

// Forward one of our own /api/* routes to the Salesive Apps API and send the answer
// back. The store and the token are added here, on the server.
export async function proxy(req, res, next, { path, method = "GET", body }) {
    try {
        const options = { method };
        if (body !== undefined) options.body = JSON.stringify(body);
        sendResult(res, await callSalesiveApi(req.shop, path, options));
    } catch (err) {
        next(err);
    }
}

export function sendResult(res, { ok, status, data }) {
    if (ok) return res.status(status).json(data);
    // The app token died. The front end asks for a new one and repeats the call.
    if (status === 401) {
        return res.status(401).json({ success: false, code: "token_dead", message: "Reconnecting to Salesive." });
    }
    if (status === 403) {
        return res.status(403).json({ success: false, code: "missing_permission", message: data?.message || "This app doesn't have permission to do that." });
    }
    if (!data) return res.status(502).json({ success: false, message: "Salesive didn't answer. Try again in a moment." });
    return res.status(status).json({ success: false, message: data.message || "Something went wrong. Try again." });
}

// A query string from only the named keys, so a browser can't add its own.
export function pickQuery(query, allowed) {
    const params = new URLSearchParams();
    for (const key of allowed) {
        const value = query[key];
        if (typeof value === "string" && value) params.set(key, value);
    }
    const qs = params.toString();
    return qs ? `?${qs}` : "";
}

export const seg = (v) => encodeURIComponent(String(v));
