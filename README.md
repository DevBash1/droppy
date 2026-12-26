# Droppy

A [Salesive](https://salesive.com) app for selling products from other shops. The merchant pastes a link, sets the profit, checks everything and adds the product to the store.

Install, session tokens, webhooks and token refresh come from [salesive-app-starter](https://github.com/Eoion/salesive-app-starter). Read its README first.

## What is read from a link

| Shop | Read | The merchant adds |
| --- | --- | --- |
| Amazon | Name, price, pictures, description, weight | Category |
| AliExpress | Name and one picture. The page carries no price | What they pay, category |
| Any other | Nothing, the page isn't opened | Everything |

- One ordinary request per link, no proxy and no hidden browser. When a shop refuses, the merchant fills the product in.
- Amazon and AliExpress refuse requests from hosting companies such as Vercel (seen 2026-12-26), so online the merchant usually fills the product in. The way out is their official APIs, not a disguise.
- Only addresses in `server/droppy/reader.js` are ever opened, on every redirect too.

## Prices

- The currency is read from the price itself, because Amazon shows a visitor in Nigeria naira. A price without a currency we know is left empty, never guessed.
- Rates come from [Exchange Rate API](https://www.exchangerate-api.com), into the store's own currency. Without rates, the merchant types the price.
- The server saves exactly the price the merchant saw. It converts nothing.

## Run it

```bash
npm install
cp .env.example .env
npm run dev
npm test
TEST_MONGODB_URI=mongodb://127.0.0.1:27017/droppy_test npm test   # the same on MongoDB
```

On Vercel it needs `MONGODB_URI`.
