// Droppy's own routes against a made-up Salesive. No network.
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

Object.assign(process.env, { SALESIVE_CLIENT_ID: "app_mine", SALESIVE_CLIENT_SECRET: "sk_mine", SALESIVE_WEBHOOK_SECRET: "whsec_mine", SALESIVE_API_BASE: "https://api.salesive.test" });
// TEST_MONGODB_URI runs the same tests on a throwaway database.
if (process.env.TEST_MONGODB_URI) process.env.MONGODB_URI = process.env.TEST_MONGODB_URI;
else delete process.env.MONGODB_URI;
delete process.env.VERCEL;
delete process.env.SALESIVE_SCOPES;

const { createApp } = await import("../server/app.js");
const { store } = await import("../server/store.js");
const { db, initDb } = await import("../server/droppy/db.js");
await initDb();
const { __setJwksFetcher } = await import("../server/sessionToken.js");
const { ratesTo } = await import("../server/droppy/rates.js");

const { privateKey, publicKey } = crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" });
__setJwksFetcher(async () => ({ keys: [{ ...publicKey.export({ format: "jwk" }), kid: "k", alg: "ES256", use: "sig" }] }));
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const bearer = (dest) => {
    const now = Math.floor(Date.now() / 1000);
    const input = `${b64({ alg: "ES256", typ: "JWT", kid: "k" })}.${b64({ iss: "https://api.salesive.test", dest, aud: "app_mine", sub: "u", role: "owner", purpose: "session", iat: now, exp: now + 60 })}`;
    return `Bearer ${input}.${crypto.sign("sha256", Buffer.from(input), { key: privateKey, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
};

let sent, refuse, ratesDown;
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, options = {}) => {
    const u = new URL(url);
    if (u.hostname === "127.0.0.1") return realFetch(url, options);
    const reply = (status, body) => new Response(JSON.stringify(body), { status });
    if (u.hostname === "open.er-api.com") return ratesDown ? reply(503, {}) : reply(200, { rates: { USD: 1, NGN: 1500, GBP: 0.75 } });
    if (u.hostname.endsWith("amazon.com")) return new Response('<span id="productTitle">Tote</span><div id="corePrice_feature_div"><span class="a-price"><span class="a-offscreen">$10.00</span></span></div>');
    if (u.pathname === "/api/v1/categories" && !options.method?.startsWith("P")) return reply(200, { data: { categories: [{ _id: "2", name: "Shoes" }, { _id: "1", name: "Bags" }], total: 2 } });
    if (u.pathname === "/api/v1/products") {
        sent.push(JSON.parse(options.body));
        return refuse ? reply(400, { message: "Weight is too high" }) : reply(201, { data: { _id: `p${sent.length}` } });
    }
    return reply(404, {});
};

const server = createApp().listen(0);
test.after(() => {
    server.close();
    store.close();
    db.close();
});
const call = async (path, body, shop = "store1") => {
    const res = await realFetch(`http://127.0.0.1:${server.address().port}/api${path}`, {
        method: body ? "POST" : "GET",
        headers: { authorization: bearer(shop), "content-type": "application/json" },
        body: body && JSON.stringify(body),
    });
    return { status: res.status, ...(await res.json()) };
};
const URL1 = "https://www.amazon.com/dp/B0ABCDEF12";
const good = { url: `${URL1}?tag=x`, source: "Amazon", name: "Tote", description: "", price: "19500", quantity: "10", weight: "0.5", markup: "30", category: "6b0000000000000000000001", images: ["https://m/1.jpg", "javascript:alert(1)"], listed: false };

test.beforeEach(async () => {
    [sent, refuse, ratesDown] = [[], false, false];
    for (const shop of ["store1", "store2"]) {
        await db.eraseShop(shop);
        await store.updateInstallation(shop, { accessToken: "a", expiresAt: Date.now() + 1e7, tokenInvalidAt: null, scopes: "READ_INVENTORY WRITE_INVENTORY READ_CATEGORIES WRITE_CATEGORIES" });
    }
});

test("no rates means no rates, never a made-up number", async () => {
    ratesDown = true;
    assert.equal(await ratesTo("NGN"), null);
});

test("the first screen: rates into the store's currency, categories in order", async () => {
    const { data } = await call("/start?currency=ngn");
    assert.equal(data.rates.USD, 1500);
    assert.equal(data.rates.GBP, 2000);
    assert.equal(data.rates.NGN, 1);
    assert.deepEqual(data.categories.map((c) => c.name), ["Bags", "Shoes"]);
    assert.equal(data.markup, 30);
    assert.deepEqual(data.imports, []);
    assert.equal((await call("/start?currency=ZZZ")).data.rates, null);
});

test("a product is added at exactly the price the merchant saw, and remembered", async () => {
    const r = await call("/products", { ...good, markup: "45" });
    assert.equal(r.status, 201);
    assert.deepEqual(sent, [{ name: "Tote", description: "Tote", price: 19500, quantity: 10, weight: 0.5, category: good.category, images: ["https://m/1.jpg"], listed: false }]);
    const { data } = await call("/start?currency=NGN");
    assert.equal(data.markup, 45);
    assert.equal(data.imports[0].productId, "p1");
    // The same link again says so, but only to this store.
    assert.equal((await call("/read", { url: URL1 })).data.before.productId, "p1");
    assert.equal((await call("/read", { url: URL1 }, "store2")).data.before, null);
    assert.deepEqual((await call("/start?currency=NGN", null, "store2")).data.imports, []);
});

test("mistakes are caught before Salesive is asked", async () => {
    for (const [change, text] of [
        [{ name: " " }, /name/], [{ name: "x".repeat(101) }, /100/], [{ price: "" }, /price/], [{ price: "0" }, /price/], [{ price: "abc" }, /price/],
        [{ quantity: "1.5" }, /whole/], [{ quantity: "" }, /whole/], [{ weight: "0" }, /weight/], [{ category: "" }, /category/],
    ]) {
        const r = await call("/products", { ...good, ...change });
        assert.equal(r.status, 400, JSON.stringify(change));
        assert.match(r.message, text);
    }
    assert.equal(sent.length, 0);
});

test("a refusal from Salesive is shown and nothing is remembered", async () => {
    refuse = true;
    const r = await call("/products", good);
    assert.equal(r.status, 400);
    assert.equal(r.message, "Weight is too high");
    assert.deepEqual((await call("/start?currency=NGN")).data.imports, []);
});

test("links: a bad one, a shop we can't read, and nobody signed in", async () => {
    assert.equal((await call("/read", { url: "hello" })).status, 400);
    const other = (await call("/read", { url: "https://shop.example/x" })).data;
    assert.equal(other.shop, null);
    assert.equal(other.product, null);
    assert.equal((await call("/read", { url: URL1 })).data.product.price.amount, 10);
    const res = await realFetch(`http://127.0.0.1:${server.address().port}/api/start`);
    assert.equal(res.status, 401);
});
