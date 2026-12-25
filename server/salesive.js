import crypto from "crypto";
import { config, redirectUri } from "./config.js";
import { store } from "./store.js";

// Everything that talks to Salesive: PKCE, tokens, refresh and API calls.

const base64url = (buf) => buf.toString("base64url");

export function createPkce() {
    const codeVerifier = base64url(crypto.randomBytes(32));
    const codeChallenge = base64url(crypto.createHash("sha256").update(codeVerifier).digest());
    return { codeVerifier, codeChallenge };
}

export const randomState = () => base64url(crypto.randomBytes(16));

// Read the endpoints from the discovery document. The consent screen lives on the
// dashboard host and the token endpoint on the API host.
let discoveryCache = null;
export async function getDiscovery() {
    if (discoveryCache) return discoveryCache;
    const res = await fetch(`${config.apiBase}/.well-known/oauth-authorization-server`, {
        signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`discovery failed (${res.status})`);
    discoveryCache = await res.json();
    return discoveryCache;
}

export async function buildAuthorizeUrl({ codeChallenge, state, prompt }) {
    const { authorization_endpoint } = await getDiscovery();
    const u = new URL(authorization_endpoint);
    u.searchParams.set("response_type", "code");
    u.searchParams.set("client_id", config.clientId);
    u.searchParams.set("redirect_uri", redirectUri);
    u.searchParams.set("scope", config.scopes);
    u.searchParams.set("code_challenge", codeChallenge);
    u.searchParams.set("code_challenge_method", "S256");
    u.searchParams.set("state", state);
    // "create" sends a visitor with no Salesive account to signup, not login.
    if (prompt === "create") u.searchParams.set("prompt", "create");
    return u.toString();
}

// ── Tokens ────────────────────────────────────────────────────────────────────
async function postToken(body) {
    const { token_endpoint } = await getDiscovery();
    const res = await fetch(token_endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, client_id: config.clientId, client_secret: config.clientSecret }),
        signal: AbortSignal.timeout(15_000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
        const err = new Error(`token endpoint ${res.status}`);
        err.status = res.status;
        // Why a session token was refused: not_installed, token_used, token_expired
        // or token_invalid.
        err.reason = data?.data?.reason || null;
        throw err;
    }
    return data;
}

export const exchangeCode = ({ code, codeVerifier }) =>
    postToken({
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri,
        code_verifier: codeVerifier,
    });

// Trade a session token from the dashboard for an app token. This is how an embedded
// app gets its token with no redirect. Each session token can be exchanged once.
export const exchangeSessionToken = (sessionToken) =>
    postToken({
        grant_type: "urn:ietf:params:oauth:grant-type:token-exchange",
        subject_token: sessionToken,
        subject_token_type: "urn:ietf:params:oauth:token-type:id_token",
    });

const refreshTokens = (refreshToken) =>
    postToken({ grant_type: "refresh_token", refresh_token: refreshToken });

// The token response doesn't say which store it is for, so ask.
export async function fetchTokenContext(accessToken) {
    const res = await fetch(`${config.apiBase}/api/v1/app/context`, {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null;
    return (await res.json())?.data || null;
}

export async function saveTokens(shop, tokens) {
    await store.updateInstallation(shop, {
        accessToken: tokens.access_token,
        refreshToken: tokens.refresh_token,
        scopes: tokens.scope || config.scopes,
        // A minute early, so a token never expires on its way to Salesive.
        expiresAt: Date.now() + (Number(tokens.expires_in || 3600) - 60) * 1000,
        tokenInvalidAt: null,
    });
}

// The token stopped working. This is NOT an uninstall: only the app/uninstalled
// webhook is. Keep the record, and the next visit from the dashboard trades a session
// token for a new pair (POST /api/session).
async function markTokenDead(shop) {
    // Uninstalled in the meantime? Then don't bring the record back.
    if (await store.getInstallation(shop)) await store.updateInstallation(shop, { tokenInvalidAt: Date.now() });
}

// One refresh at a time per store. A refresh token works once and is replaced each time.
const refreshing = new Map();
export function getValidAccessToken(shop) {
    const key = String(shop);
    if (!refreshing.has(key)) {
        refreshing.set(key, resolveAccessToken(key).finally(() => refreshing.delete(key)));
    }
    return refreshing.get(key);
}

const isFresh = (inst) =>
    Boolean(inst?.accessToken) && !inst.tokenInvalidAt && (!inst.expiresAt || Date.now() < inst.expiresAt);

async function resolveAccessToken(shop) {
    const inst = await store.getInstallation(shop);
    if (!inst || inst.tokenInvalidAt) return null;
    if (isFresh(inst)) return inst.accessToken;
    if (!inst.refreshToken) return null;

    let tokens;
    try {
        tokens = await refreshTokens(inst.refreshToken);
    } catch (err) {
        // A network error or a 5xx may pass, so keep everything for the next request.
        if (err?.status !== 400 && err?.status !== 401) return null;
        // Another server may have refreshed at the same moment and won. Give it a
        // moment to save, then use its token.
        for (const wait of [0, 300, 700]) {
            if (wait) await new Promise((r) => setTimeout(r, wait));
            const latest = await store.getInstallation(shop);
            if (latest?.refreshToken !== inst.refreshToken) return isFresh(latest) ? latest.accessToken : null;
        }
        await markTokenDead(shop);
        return null;
    }
    await saveTokens(shop, tokens);
    return tokens.access_token;
}

// Call the Salesive API as the installed app. The token names the store, so you never
// send a store id. Resolves with { ok, status, data }, where data is the full response.
export async function callSalesiveApi(shop, pathWithQuery, options = {}) {
    const token = await getValidAccessToken(shop);
    if (!token) return { ok: false, status: 401, data: null };
    let res;
    try {
        res = await fetch(`${config.apiBase}${pathWithQuery}`, {
            ...options,
            headers: {
                Authorization: `Bearer ${token}`,
                "Content-Type": "application/json",
                ...(options.headers || {}),
            },
            signal: AbortSignal.timeout(20_000),
        });
    } catch {
        return { ok: false, status: 0, data: null };
    }
    if (res.status === 401) await markTokenDead(shop);
    return { ok: res.ok, status: res.status, data: await res.json().catch(() => null) };
}
