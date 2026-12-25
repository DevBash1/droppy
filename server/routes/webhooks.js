import { Router } from "express";
import crypto from "crypto";
import { config } from "../config.js";
import { store } from "../store.js";

// POST /webhooks: signed store events. req.body is the raw bytes (server/app.js), so the
// signature is checked over exactly what was sent.
//
// An event says WHAT changed (topic, resourceId), never the record. Read the record with
// callSalesiveApi(event.shopId, ...) if you need it.
//
// `onEvent(event)` gets every event. Two are handled here for you:
//   app/uninstalled  the ONLY sign that a merchant removed the app
//   shop/redact      Salesive asks you to erase the store's data
export default function webhookRouter({ onEvent, onErase } = {}) {
    const router = Router();

    router.post("/", async (req, res) => {
        const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.from("");
        if (!validSignature(raw, req.get("X-Salesive-Hmac-SHA256"))) {
            return res.status(401).json({ error: "invalid signature" });
        }
        let event;
        try {
            event = JSON.parse(raw.toString("utf8"));
        } catch {
            return res.status(400).json({ error: "invalid json" });
        }

        // Answer after the work, not before: a serverless function can be frozen the
        // moment it responds. Keep the work short. On a 500, Salesive sends it again.
        try {
            const { shopId, topic } = event;
            if (shopId && (topic === "app/uninstalled" || topic === "shop/redact")) {
                await onErase?.(String(shopId));
                await store.removeInstallation(shopId);
            } else if (shopId && topic) {
                await onEvent?.(event);
            }
            res.sendStatus(200);
        } catch (err) {
            console.error(`[webhooks] ${event?.topic} failed:`, err.message);
            res.sendStatus(500);
        }
    });

    return router;
}

function validSignature(raw, signature) {
    if (!config.webhookSecret || !signature) return false;
    const expected = crypto.createHmac("sha256", config.webhookSecret).update(raw).digest("base64");
    return signature.length === expected.length && crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
}
