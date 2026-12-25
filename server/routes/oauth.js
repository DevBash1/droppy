import { Router } from "express";
import { config } from "../config.js";
import { store } from "../store.js";
import {
    buildAuthorizeUrl,
    createPkce,
    exchangeCode,
    fetchTokenContext,
    randomState,
    saveTokens,
} from "../salesive.js";

// Install with OAuth 2.1 + PKCE. A merchant arrives at the callback in one of two ways:
//
//   From GET /oauth/start, your own link. We made the PKCE pair and kept the verifier.
//   From Install in the Salesive marketplace. Salesive made the pair and puts the
//     verifier in the URL fragment (#code_verifier=...), which a browser never sends to
//     a server. So the callback answers with a small page that reads it and finishes
//     through POST /oauth/complete.
//
// Both end back in the dashboard with your app open.
//
//   GET  /oauth/start?shop=<id>       begin an install
//   GET  /oauth/start?prompt=create   the same, as a "Sign up with Salesive" link
//   GET  /oauth/callback              your registered redirect URI
//   POST /oauth/complete              { code, verifier } from the page above

// `onInstalled(shop)` runs after every install. Use it to set things up for the store.
export default function oauthRouter({ onInstalled } = {}) {
    const router = Router();

    // Trade the code for tokens and return where to send the merchant.
    async function finish({ code, codeVerifier }) {
        const tokens = await exchangeCode({ code, codeVerifier });
        const context = await fetchTokenContext(tokens.access_token);
        const shop = context?.store?.id;
        if (!shop) throw Object.assign(new Error("no store for this token"), { status: 502 });
        await saveTokens(shop, tokens);
        try {
            await onInstalled?.(String(shop));
        } catch (err) {
            console.error("[install] setup failed:", err.message);
        }
        const slug = context.app?.slug;
        return slug
            ? `${config.dashboardUrl}/apps/launch/${encodeURIComponent(slug)}`
            : `${config.dashboardUrl}/apps`;
    }

    router.get("/start", async (req, res, next) => {
        try {
            const { codeVerifier, codeChallenge } = createPkce();
            const state = randomState();
            await store.putPending(state, { codeVerifier });
            res.redirect(await buildAuthorizeUrl({ codeChallenge, state, prompt: req.query.prompt }));
        } catch (err) {
            next(err);
        }
    });

    router.get("/callback", async (req, res) => {
        const code = typeof req.query.code === "string" ? req.query.code : "";
        const state = typeof req.query.state === "string" ? req.query.state : "";
        if (req.query.error) return page(res, 200, "The app wasn't installed. You can close this page.");
        if (!code) return page(res, 400, "This install link is incomplete. Install the app again from your dashboard.");

        const pending = state ? await store.takePending(state) : null;
        if (!pending) return fragmentPage(res);
        try {
            res.redirect(await finish({ code, codeVerifier: pending.codeVerifier }));
        } catch (err) {
            console.error("[install] callback failed:", err.message);
            page(res, 400, "We couldn't finish the install. Install the app again from your dashboard.");
        }
    });

    router.post("/complete", async (req, res) => {
        const { code, verifier } = req.body || {};
        const ok = [code, verifier].every((v) => typeof v === "string" && v && v.length <= 512);
        if (!ok) return res.status(400).json({ message: "This install link is incomplete." });
        try {
            res.json({ redirect: await finish({ code, codeVerifier: verifier }) });
        } catch (err) {
            console.error("[install] complete failed:", err.message);
            res.status(400).json({ message: "This install link has expired. Install the app again from your dashboard." });
        }
    });

    return router;
}

const SHELL = (text, script = "") => `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Installing</title>
<style>body{font:15px/1.5 system-ui,sans-serif;color:#0b1220;display:grid;place-items:center;min-height:100vh;margin:0}
main{max-width:24rem;padding:0 1.5rem;text-align:center}a{color:#0d65d9;font-weight:600}</style></head>
<body><main><p id="m">${text}</p><p><a id="a" href="${config.dashboardUrl}/apps"${script ? " hidden" : ""}>Go to your dashboard</a></p></main>${script}</body></html>`;

function page(res, status, text) {
    res.status(status).set("Cache-Control", "no-store").type("html").send(SHELL(text));
}

function fragmentPage(res) {
    res.set("Cache-Control", "no-store").set("Referrer-Policy", "no-referrer");
    res.type("html").send(
        SHELL(
            "Finishing the install...",
            `<script>(function(){
var m=document.getElementById("m"),a=document.getElementById("a");
var v=new URLSearchParams(location.hash.slice(1)).get("code_verifier"),c=new URLSearchParams(location.search).get("code");
history.replaceState(null,"",location.pathname);
function stop(t){m.textContent=t;a.hidden=false}
if(!v||!c)return stop("This install link is incomplete. Install the app again from your dashboard.");
fetch("/oauth/complete",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({code:c,verifier:v})})
.then(function(r){return r.json()}).then(function(d){d.redirect?location.replace(d.redirect):stop(d.message||"We couldn't finish the install.")})
.catch(function(){stop("We couldn't finish the install. Check your internet and try again from your dashboard.")});
})()</script>`,
        ),
    );
}
