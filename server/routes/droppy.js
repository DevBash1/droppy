import { Router } from "express";
import { requireSession } from "../middleware/requireSession.js";
import { callSalesiveApi } from "../salesive.js";
import { proxy, sendResult } from "./proxy.js";
import { cleanUrl, readProduct } from "../droppy/reader.js";
import { ratesTo } from "../droppy/rates.js";
import { db } from "../droppy/db.js";

const router = Router();
router.use(requireSession);
const fail = (res, status, message) => res.status(status).json({ success: false, message });
const wrap = (fn) => (req, res, next) => fn(req, res).catch(next);

// GET /api/start?currency=NGN: what the first screen needs.
router.get(
    "/start",
    wrap(async (req, res) => {
        const currency = String(req.query.currency || "").toUpperCase();
        const [rates, imports, settings, categories] = await Promise.all([
            ratesTo(currency),
            db.listImports(req.shop),
            db.getSettings(req.shop),
            callSalesiveApi(req.shop, "/api/v1/categories?limit=200"),
        ]);
        if (!categories.ok) return sendResult(res, categories);
        const list = (categories.data?.data?.categories || []).map((c) => ({ id: c._id, name: c.name }));
        res.json({ success: true, data: { rates, imports, markup: settings.markup ?? 30, categories: list.sort((a, b) => a.name.localeCompare(b.name)) } });
    }),
);

// POST /api/read { url }: read another shop's page. Nothing is saved.
router.post(
    "/read",
    wrap(async (req, res) => {
        const url = cleanUrl(req.body?.url);
        if (!url) return fail(res, 400, "That doesn't look like a link. Copy the product's address and paste it here.");
        const found = await readProduct(url);
        const before = await db.findImport(req.shop, found.url);
        res.json({ success: true, data: { ...found, before: before ? { productId: before.productId, at: before.at } : null } });
    }),
);

router.post("/categories", (req, res, next) => {
    const name = String(req.body?.name || "").trim();
    if (!name) return fail(res, 400, "Give the category a name.");
    return proxy(req, res, next, { path: "/api/v1/categories", method: "POST", body: { name } });
});

// POST /api/products: add the reviewed product to the store. `price` is the final price in
// the store's own currency, exactly as the merchant saw it. Nothing is converted here.
router.post(
    "/products",
    wrap(async (req, res) => {
        const b = req.body || {};
        const text = (v, max) => String(v ?? "").trim().slice(0, max);
        const number = (v) => (v === "" || v === null || v === undefined ? NaN : Number(v));
        const name = text(b.name, 200);
        const [price, quantity, weight, markup] = [b.price, b.quantity, b.weight, b.markup].map(number);
        const images = (Array.isArray(b.images) ? b.images : []).filter((i) => typeof i === "string" && /^https:\/\/\S+$/.test(i)).slice(0, 10);

        if (!name) return fail(res, 400, "Give the product a name.");
        if (name.length > 100) return fail(res, 400, "The name can have 100 characters at most.");
        if (!(price > 0)) return fail(res, 400, "Set a price to sell it for.");
        if (!(Number.isInteger(quantity) && quantity >= 0)) return fail(res, 400, "The quantity must be a whole number.");
        if (!(weight > 0)) return fail(res, 400, "Set the weight in kilos. Delivery prices need it.");
        if (!/^[a-f0-9]{24}$/i.test(String(b.category))) return fail(res, 400, "Pick a category.");

        const result = await callSalesiveApi(req.shop, "/api/v1/products", {
            method: "POST",
            body: JSON.stringify({
                name,
                description: text(b.description, 10_000) || name,
                price: Math.round(price * 100) / 100,
                quantity,
                weight,
                category: b.category,
                images,
                listed: b.listed !== false,
            }),
        });
        if (!result.ok) return sendResult(res, result);
        const product = result.data?.data;
        const item = { url: cleanUrl(b.url), source: text(b.source, 40) || null, productId: String(product?._id || ""), name, image: images[0] || null, price };
        // The product exists now. A lost history line must not look like a failed import.
        await Promise.all([db.addImport(req.shop, item), markup >= 0 && markup <= 10_000 ? db.saveSettings(req.shop, { markup }) : null]).catch((err) =>
            console.error("[droppy] history not saved:", err.message),
        );
        res.status(201).json({ success: true, data: { id: item.productId, name, image: item.image } });
    }),
);

export default router;
