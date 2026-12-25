import { bearerFrom, verifySessionToken } from "../sessionToken.js";

// The gate for every route that touches a store's data.
//
// The front end sends `Authorization: Bearer <getSessionToken()>` with each request.
// The token is signed by Salesive and lives 60 seconds. It sets:
//
//   req.shop          the store id
//   req.salesiveUser  { id, role }, where role is "owner" or "staff"
//
// The store ALWAYS comes from here. Never take it from ?shop= or a request body: anyone
// can type those. There are no cookies, so nothing for a browser to block inside the
// dashboard's iframe, and nothing for another site to ride on.
export async function requireSession(req, res, next) {
    const token = bearerFrom(req);
    if (!token) {
        return res.status(401).json({ success: false, code: "no_session", message: "Open this app from your Salesive dashboard." });
    }
    try {
        const claims = await verifySessionToken(token);
        req.shop = String(claims.dest);
        req.salesiveUser = { id: String(claims.sub), role: claims.role || null };
        next();
    } catch (err) {
        if (err?.name === "SessionTokenError") {
            return res.status(401).json({ success: false, code: "bad_session", message: "Your session ended. Open the app again." });
        }
        next(err);
    }
}
