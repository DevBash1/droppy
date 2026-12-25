import oauthRouter from "./oauth.js";
import sessionRouter from "./session.js";
import droppyRouter from "./droppy.js";
import webhookRouter from "./webhooks.js";
import { notFound } from "../middleware/notFound.js";
import { db } from "../droppy/db.js";

// Every backend route, mounted before the front end.
export function registerRoutes(app) {
    app.use("/webhooks", webhookRouter({ onErase: (shop) => db.eraseShop(shop) }));
    app.use("/oauth", oauthRouter());
    app.use("/api/session", sessionRouter);
    app.use("/api", droppyRouter);
    app.use(["/api", "/oauth", "/webhooks"], notFound);
}
