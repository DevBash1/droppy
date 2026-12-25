// Exchange rates, once every six hours. Rates By Exchange Rate API
// (https://www.exchangerate-api.com), which asks for that link where they are shown.
const URL = "https://open.er-api.com/v6/latest/USD";
const HOUR = 3600_000;
let cache = { at: 0, rates: null };

// Units of each currency for one US dollar, or null. There is no fallback number: a wrong
// rate would put a wrong price in the store, so the merchant types the price instead.
export async function getRates() {
    if (cache.rates && Date.now() - cache.at < 6 * HOUR) return cache.rates;
    try {
        const res = await fetch(URL, { signal: AbortSignal.timeout(8000) });
        const body = await res.json();
        if (!res.ok || !(body?.rates?.USD === 1)) throw new Error(`answered ${res.status}`);
        cache = { at: Date.now(), rates: body.rates };
    } catch (err) {
        console.warn("[droppy] rates not loaded:", err.message);
        // Two days old is still close. Older isn't.
        if (Date.now() - cache.at > 48 * HOUR) return null;
    }
    return cache.rates;
}

// What one unit of each currency costs in the store's currency: { USD: 1450.2, ... }
export async function ratesTo(target) {
    const rates = await getRates();
    if (!rates?.[target]) return null;
    return Object.fromEntries(Object.entries(rates).filter(([, r]) => r > 0).map(([code, r]) => [code, rates[target] / r]));
}
