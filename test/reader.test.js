// Reading other shops' pages: which addresses, which prices, what a page gives.
import test from "node:test";
import assert from "node:assert/strict";
import { cleanUrl, parseAliExpress, parseAmazon, parsePrice, readProduct, shopOf } from "../server/droppy/reader.js";

test("only the shops we know are opened, and only over https on the usual port", () => {
    assert.equal(shopOf("https://www.amazon.com/dp/B0ABCDEF12").name, "Amazon");
    assert.equal(shopOf("https://www.amazon.co.uk/dp/B0ABCDEF12").currency, "GBP");
    assert.equal(shopOf("https://www.aliexpress.com/item/1.html").name, "AliExpress");
    for (const bad of [
        "https://amazon.com.evil.com/dp/B0ABCDEF12", "https://evil-amazon.com/", "https://127.0.0.1/", "https://localhost/", "https://169.254.169.254/latest",
        "http://www.amazon.com/dp/B0ABCDEF12", "https://www.amazon.com:8443/", "https://user@www.amazon.com/", "file:///etc/passwd", "nonsense",
    ]) assert.equal(shopOf(bad), null, bad);
});

test("links are cleaned the way people paste them", () => {
    assert.equal(cleanUrl("www.amazon.com/Some-Name/dp/b0abcdef12/ref=sr_1?tag=x"), "https://www.amazon.com/dp/B0ABCDEF12");
    assert.equal(cleanUrl("Look at this https://a.co/d/abc nice"), "https://a.co/d/abc");
    assert.equal(cleanUrl("https://www.aliexpress.com/item/100500.html?spm=a#x"), "https://www.aliexpress.com/item/100500.html");
    assert.equal(cleanUrl("hello"), null);
    assert.equal(cleanUrl(""), null);
});

test("a price is read with its own currency, or not at all", () => {
    const read = (t, usual = "USD") => Object.values(parsePrice(t, usual) || {}).join(" ");
    assert.equal(read("$19.99"), "19.99 USD");
    assert.equal(read("$19.99", "CAD"), "19.99 CAD");
    assert.equal(read("NGN11,158.05"), "11158.05 NGN");
    assert.equal(read("NGN\u00a011,158.05"), "11158.05 NGN");
    assert.equal(read("1.234,56 €", "EUR"), "1234.56 EUR");
    assert.equal(read("₹1,299", "INR"), "1299 INR");
    assert.equal(read("1 299,00 kr", "SEK"), "1299 SEK");
    assert.equal(read("1.299 TL"), "1299 TRY");
    // Never guessed.
    for (const unknown of ["11,158.05", "XOF 11,158", "", "Currently unavailable"]) assert.equal(parsePrice(unknown, "USD"), null, unknown);
});

const amazon = (price, extra = "") => `<span id="productTitle">  Canvas   Tote </span>
<div id="corePrice_feature_div"><span class="a-price a-text-price"><span class="a-offscreen">$99.00</span></span>${price}</div>
<script>{"hiRes":"https://m.media/1.jpg"},{"hiRes":"https://m.media/2.jpg"},{"hiRes":"https://m.media/1.jpg"},{"hiRes":null}</script>
<div id="feature-bullets"><ul><li><span class="a-list-item">Strong</span></li><li class="aok-hidden"><span class="a-list-item">hidden</span></li></ul></div>${extra}`;

test("an Amazon page", () => {
    const p = parseAmazon(amazon('<span class="a-price"><span class="a-offscreen">$24.50</span></span>', '<table id="productDetails_techSpec_section_1"><tr><th>Item Weight</th><td>1.2 pounds</td></tr></table>'), "USD");
    assert.deepEqual(p, { name: "Canvas Tote", description: "- Strong", images: ["https://m.media/1.jpg", "https://m.media/2.jpg"], price: { amount: 24.5, currency: "USD" }, weight: 0.54 });
    // The crossed-out price is never taken for the real one.
    assert.equal(parseAmazon(amazon(""), "USD").price, null);
    assert.equal(parseAmazon("<title>Robot Check</title>", "USD"), null);
});

test("an AliExpress page gives a name and a picture", () => {
    const p = parseAliExpress('<meta property="og:title" content="Desk Fan - AliExpress 6"><meta property="og:image" content="https://ae/1.jpg">');
    assert.deepEqual(p, { name: "Desk Fan", description: "", images: ["https://ae/1.jpg"], price: null, weight: null });
    assert.equal(parseAliExpress("<title>x</title>"), null);
});

test("a redirect to somewhere else is not followed", async (t) => {
    const asked = [];
    t.mock.method(globalThis, "fetch", async (url) => {
        asked.push(String(url));
        return new Response(null, { status: 302, headers: { location: "https://169.254.169.254/latest" } });
    });
    const r = await readProduct("https://a.co/d/abc");
    assert.equal(r.product, null);
    assert.deepEqual(asked, ["https://a.co/d/abc"]);
    assert.deepEqual(await readProduct("https://shop.example/x"), { url: "https://shop.example/x", shop: null, product: null });
    assert.equal(asked.length, 1);
});
