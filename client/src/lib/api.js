import { getSessionToken } from "./bridge.js";

// Calls to our own server. Each one carries a fresh Salesive session token, so there are
// no cookies and nothing to keep in the browser.

export class ApiError extends Error {
    constructor(status, message, code) {
        super(message);
        this.status = status;
        this.code = code || null;
    }
}

async function send(path, { method = "GET", body, freshToken = false } = {}) {
    let token;
    try {
        token = await getSessionToken({ forceRefresh: freshToken, timeoutMs: 8000 });
    } catch (e) {
        // The dashboard gives no token for a store that doesn't have the app: show Install.
        if (e.code === "not_installed") throw new ApiError(401, "This app isn't installed on this store.", e.code);
        if (e.code === "forbidden") throw new ApiError(403, "Your role can't use this app. Ask the store owner.", e.code);
        throw new ApiError(0, "Salesive didn't answer. Close the app and open it again.", "no_bridge");
    }
    let res;
    try {
        res = await fetch(`/api${path}`, {
            method,
            headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
            body: body ? JSON.stringify(body) : undefined,
        });
    } catch {
        throw new ApiError(0, "No connection. Check your internet and try again.", "offline");
    }
    const payload = await res.json().catch(() => null);
    if (!res.ok || payload?.success === false) {
        throw new ApiError(res.status, payload?.message || "Something went wrong. Try again.", payload?.code);
    }
    return payload?.data;
}

// Start or repair the session. Calls made at the same moment share one request.
let starting = null;
export function startSession() {
    const start = () => send("/session", { method: "POST", freshToken: true });
    starting ??= start()
        // A session token can be exchanged once. If ours was already used, take a new one.
        .catch((e) => (e.code === "session_stale" ? start() : Promise.reject(e)))
        .finally(() => {
            starting = null;
        });
    return starting;
}

export async function api(path, options) {
    try {
        return await send(path, options);
    } catch (e) {
        // The server lost its app token: get a new one, then repeat the call once.
        if (e.code !== "token_dead") throw e;
        await startSession();
        return send(path, options);
    }
}
