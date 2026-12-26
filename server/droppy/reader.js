import * as cheerio from "cheerio";

// Reads a product page of another shop with one ordinary request, as a visitor would.
//
//   Amazon      name, price, pictures, description, weight
//   AliExpress  name and a picture. Its page carries no price
//   other links not opened at all. The merchant fills the product in
//
// A page that refuses us is left alone: no proxies, no hidden browser. The merchant can
// always type what we can't read.

const AMAZON = {
    "amazon.com": "USD", "amazon.ca": "CAD", "amazon.com.mx": "MXN", "amazon.com.br": "BRL", "amazon.co.uk": "GBP",
    "amazon.de": "EUR", "amazon.fr": "EUR", "amazon.it": "EUR", "amazon.es": "EUR", "amazon.nl": "EUR", "amazon.com.be": "EUR",
    "amazon.ie": "EUR", "amazon.se": "SEK", "amazon.pl": "PLN", "amazon.in": "INR", "amazon.ae": "AED", "amazon.sa": "SAR",
    "amazon.sg": "SGD", "amazon.co.jp": "JPY", "amazon.com.au": "AUD", "amazon.com.tr": "TRY", "amazon.eg": "EGP", "amazon.co.za": "ZAR",
};
const ALIEXPRESS = ["aliexpress.com", "aliexpress.us"];
const SHORT = ["a.co", "amzn.to", "amzn.eu", "amzn.asia"];

const on = (host, domain) => host === domain || host.endsWith(`.${domain}`);

// Which shop an address belongs to. Only these are ever fetched, on every redirect too, so
// a link can't make the server call an address inside our own network.
export function shopOf(address) {
    let u;
    try {
        u = new URL(address);
    } catch {
        return null;
    }
    if (u.protocol !== "https:" || u.port || u.username) return null;
    const host = u.hostname.toLowerCase();
    const amazon = Object.keys(AMAZON).find((d) => on(host, d));
    if (amazon) return { name: "Amazon", currency: AMAZON[amazon] };
    if (ALIEXPRESS.some((d) => on(host, d))) return { name: "AliExpress", currency: "USD" };
    if (SHORT.includes(host)) return { name: "Amazon", currency: "USD", short: true };
    return null;
}

// "www.amazon.com/dp/B0" as people paste it, or text around a link from a phone's share.
export function cleanUrl(input) {
    const text = String(input || "").trim();
    const found = text.match(/https?:\/\/[^\s<>"']+/i)?.[0] || (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(text) ? `https://${text}` : null);
    if (!found || found.length > 2000) return null;
    try {
        const u = new URL(found.replace(/^http:/i, "https:"));
        // Amazon links carry pages of tracking. /dp/<id> is all it needs.
        const id = u.hostname.includes("amazon.") && u.pathname.match(/\/(?:dp|gp\/product|gp\/aw\/d)\/([A-Z0-9]{10})/i)?.[1];
        if (id) return `${u.origin}/dp/${id.toUpperCase()}`;
        if (shopOf(u.href)?.name === "AliExpress") return u.origin + u.pathname;
        return u.href;
    } catch {
        return null;
    }
}

const MAX_BYTES = 6 * 1024 * 1024;
async function getPage(url) {
    let next = url;
    for (let hop = 0; hop < 5; hop += 1) {
        const shop = shopOf(next);
        if (!shop) return null;
        const res = await fetch(next, {
            redirect: "manual",
            headers: {
                "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36",
                "Accept-Language": "en-US,en;q=0.9",
                Accept: "text/html",
            },
            signal: AbortSignal.timeout(12_000),
        });
        if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
            await res.body?.cancel();
            next = new URL(res.headers.get("location"), next).href;
            if (shop.short) next = cleanUrl(next) || next;
            continue;
        }
        if (!res.ok || !res.body) {
            console.warn(`[droppy] ${shop.name} answered ${res.status}`);
            return null;
        }
        const chunks = [];
        let size = 0;
        for await (const chunk of res.body) {
            size += chunk.length;
            if (size > MAX_BYTES) return null;
            chunks.push(chunk);
        }
        return { shop, url: next, html: Buffer.concat(chunks).toString("utf8") };
    }
    return null;
}

const SIGNS = [
    [/US\s?\$/, "USD"], [/CA\s?\$|C\$/, "CAD"], [/AU\s?\$|A\$/, "AUD"], [/S\$/, "SGD"], [/R\$/, "BRL"], [/MX\s?\$/, "MXN"],
    [/₦/, "NGN"], [/£/, "GBP"], [/€/, "EUR"], [/₹/, "INR"], [/¥|￥/, "JPY"], [/₵/, "GHS"], [/zł/, "PLN"], [/₺|(?<![A-Z])TL(?![A-Z])/, "TRY"], [/(?<![a-z])kr(?![a-z])/i, "SEK"],
];
const CODES = /(?<![A-Z])(USD|EUR|GBP|NGN|GHS|KES|ZAR|CAD|AUD|INR|AED|SAR|SGD|JPY|BRL|MXN|SEK|PLN|TRY|EGP|CNY|HKD|NZD|CHF)(?![A-Z])/;

// The currency comes from the text, not from the shop: amazon.com shows naira to a visitor
// in Nigeria ("NGN11,158.05"). Only a bare "$" takes the shop's `usual` currency. With no
// sign we know, there is no price: a guess could be a thousand times wrong.
export function parsePrice(text, usual) {
    const s = String(text || "").replace(/\u00a0/g, " ").trim();
    const digits = s.match(/\d[\d.,' ]*/)?.[0].replace(/[' ]/g, "").replace(/[.,]+$/, "");
    if (!digits) return null;
    const currency = s.match(CODES)?.[1] || SIGNS.find(([re]) => re.test(s))?.[1] || (/^\$|\$$/.test(s) ? usual : null);
    // The last separator is the decimal one when one or two digits follow it.
    const at = Math.max(digits.lastIndexOf("."), digits.lastIndexOf(","));
    const decimals = at >= 0 && digits.length - at - 1 <= 2 ? digits.slice(at + 1) : "";
    const whole = (decimals ? digits.slice(0, at) : digits).replace(/[.,]/g, "");
    const amount = Number(decimals ? `${whole}.${decimals}` : whole);
    return amount > 0 && currency ? { amount, currency } : null;
}

const tidy = (t) => String(t || "").replace(/[\u200e\u200f\u202a-\u202e]/g, "").replace(/\s+/g, " ").trim();

function toKilos(text) {
    const m = tidy(text).match(/([\d.,]+)\s*(kilograms?|kg|grams?|g|pounds?|lbs?|ounces?|oz)\b/i);
    if (!m) return null;
    const unit = m[2].toLowerCase();
    const factor = unit.startsWith("k") ? 1 : unit.startsWith("g") ? 0.001 : unit.startsWith("o") ? 0.0283495 : 0.453592;
    const kilos = Number(m[1].replace(",", ".")) * factor;
    return kilos > 0 && kilos < 1000 ? Math.max(0.01, Math.round(kilos * 100) / 100) : null;
}

export function parseAmazon(html, usual) {
    const $ = cheerio.load(html);
    const name = tidy($("#productTitle").first().text());
    if (!name) return null;

    const spots = ["#corePrice_feature_div", "#corePriceDisplay_desktop_feature_div", "#apex_desktop", "#price_inside_buybox", "#corePrice_desktop"];
    let price = null;
    for (const spot of spots) {
        // Skip the crossed-out old price.
        const el = $(spot).find(".a-price:not(.a-text-price) .a-offscreen").first();
        price ||= parsePrice(el.text() || ($(spot).children().length ? "" : $(spot).text()), usual);
    }

    const pictures = [...html.matchAll(/"hiRes"\s*:\s*"(https:[^"]+)"/g)].map((m) => m[1].replace(/\\\//g, "/"));
    const landing = $("#landingImage").attr("data-old-hires") || $("#landingImage").attr("src");
    if (!pictures.length && /^https:/.test(landing || "")) pictures.push(landing);

    const points = $("#feature-bullets li:not(.aok-hidden) .a-list-item").map((_, el) => tidy($(el).text())).get();
    const about = tidy($("#productDescription p, #productDescription span").first().text());
    const facts = $("#productDetails_techSpec_section_1 tr, #productDetails_detailBullets_sections1 tr, #detailBullets_feature_div li, .prodDetTable tr");
    const weight = facts.map((_, el) => tidy($(el).text())).get().find((t) => /item weight/i.test(t)) || "";

    return {
        name,
        description: [about, points.filter(Boolean).map((p) => `- ${p}`).join("\n")].filter(Boolean).join("\n\n").slice(0, 5000),
        images: [...new Set(pictures)].slice(0, 10),
        price,
        weight: toKilos(weight.replace(/^.*item weight/i, "")),
    };
}

export function parseAliExpress(html) {
    const $ = cheerio.load(html);
    const meta = (p) => $(`meta[property="${p}"]`).attr("content");
    const name = tidy(meta("og:title")).replace(/\s*[-|]\s*AliExpress.*$/i, "");
    if (!name || /^aliexpress/i.test(name)) return null;
    const image = meta("og:image");
    return { name, description: "", images: /^https:/.test(image || "") ? [image] : [], price: null, weight: null };
}

// { url, shop, product }. product is null when there is nothing to read.
export async function readProduct(url) {
    const shop = shopOf(url);
    if (!shop) return { url, shop: null, product: null };
    let page = null;
    try {
        page = await getPage(url);
    } catch (err) {
        console.warn("[droppy] page not read:", err.name);
    }
    if (!page) return { url, shop: shop.name, product: null };
    const product = page.shop.name === "Amazon" ? parseAmazon(page.html, page.shop.currency) : parseAliExpress(page.html);
    if (!product) {
        const title = page.html.match(/<title[^>]*>([^<]{0,80})/i)?.[1]?.trim();
        console.warn(`[droppy] ${page.shop.name} sent a page without a product: ${page.html.length} characters, title "${title || ""}"`);
    }
    return { url: cleanUrl(page.url) || url, shop: page.shop.name, product };
}
