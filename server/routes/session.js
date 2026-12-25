import { Router } from "express";
import { config } from "../config.js";
import { store } from "../store.js";
import { callSalesiveApi, exchangeSessionToken, saveTokens } from "../salesive.js";
import { bearerFrom } from "../sessionToken.js";
import { requireSession } from "../middleware/requireSession.js";

// POST /api/session: the first call the front end makes, with a NEW session token
// (getSessionToken({ forceRefresh: true })).
//
// It makes sure this store has a working app token, then returns what the UI needs to
// start. The app token itself never leaves the server. Refusals:
//
//   401 not_installed   show the install screen
//   409 session_stale   this session token was already used: get a new one and retry
const router = Router();

const split = (scopes) => String(scopes || "").split(/[\s,]+/).filter(Boolean);

router.post("/", requireSession, async (req, res, next) => {
    try {
        const required = split(config.scopes);
        const missing = (inst) => required.filter((s) => !split(inst?.scopes).includes(s));

        const readContext = () => callSalesiveApi(req.shop, "/api/v1/app/context");

        // Asking for the store is also the test that our app token still works: one that
        // looks fresh here may have been ended by an uninstall.
        let context = await readContext();
        let inst = await store.getInstallation(req.shop);

        // Exchange when it doesn't, and also when a permission is missing: the merchant
        // may have approved it since.
        if (context.status === 401 || missing(inst).length) {
            try {
                await saveTokens(req.shop, await exchangeSessionToken(bearerFrom(req)));
                context = await readContext();
            } catch (err) {
                if (err?.status !== 400 && err?.status !== 401) throw err;
                if (err.reason === "not_installed") {
                    return res.status(401).json({ success: false, code: "not_installed", message: "This app isn't installed on this store yet." });
                }
                if (!context.ok) {
                    return res.status(409).json({ success: false, code: "session_stale", message: "Your session needs a refresh. Try again." });
                }
            }
        }
        if (!context.ok) {
            return res.status(502).json({ success: false, code: "salesive_unavailable", message: "Salesive didn't answer. Try again in a moment." });
        }
        inst = await store.getInstallation(req.shop);
        const s = context.data?.data?.store || {};
        res.json({
            success: true,
            data: {
                store: {
                    id: req.shop,
                    name: s.name || null,
                    logo: s.logo || null,
                    url: s.url || null,
                    currency: { code: s.currency?.code || "NGN", symbol: s.currency?.symbol || null },
                },
                role: req.salesiveUser.role,
                missingScopes: missing(inst),
            },
        });
    } catch (err) {
        next(err);
    }
});

export default router;
