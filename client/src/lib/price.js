// All price maths, in one place. Prices are in the store's currency unless named "cost".

export const toNumber = (v) => (v === "" || v === null || v === undefined ? NaN : Number(v));

// Whole numbers from 100 up: nobody prices at ₦16,179.17.
export const round = (n) => (n >= 100 ? Math.round(n) : Math.round(n * 100) / 100);

// What the merchant pays, in the store's currency. null when we can't know.
export function costIn(cost, storeCurrency, rates) {
    const amount = toNumber(cost.amount);
    if (!(amount > 0)) return null;
    if (cost.currency === storeCurrency) return amount;
    const rate = rates?.[cost.currency];
    return rate > 0 ? amount * rate : null;
}

export const priceFrom = (cost, markup) => (cost === null || !(toNumber(markup) >= 0) ? null : round(cost * (1 + Number(markup) / 100)));
export const markupFrom = (cost, price) => (cost && toNumber(price) > 0 ? Math.round((Number(price) / cost - 1) * 1000) / 10 : null);

export function money(value, currency) {
    const n = Number(value) || 0;
    const places = Number.isInteger(n) ? 0 : 2;
    const text = Math.abs(n).toLocaleString("en", { minimumFractionDigits: places, maximumFractionDigits: places });
    return `${n < 0 ? "-" : ""}${currency?.symbol || `${currency?.code || ""} `}${text}`;
}

const COMMON = ["USD", "GBP", "EUR", "CNY", "NGN", "GHS", "KES", "ZAR", "AED", "INR", "CAD", "AUD", "TRY"];
export const currencyChoices = (...first) => [...new Set([...first.filter(Boolean), ...COMMON])];
