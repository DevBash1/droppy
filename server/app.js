import express from "express";
import { registerRoutes } from "./routes/index.js";
import { errorHandler } from "./middleware/errors.js";

// The Express app, with no idea how it is hosted. Two entry points use it:
//
//   server/index.js  one long-lived Node process: local dev, or any always-on host.
//   api/index.js     a Vercel function. The CDN serves the front end there.
export function createApp() {
    const app = express();
    app.disable("x-powered-by");

    // Webhook signatures cover the raw bytes, so /webhooks must get them BEFORE
    // express.json turns the body into an object.
    app.use("/webhooks", express.raw({ type: () => true, limit: "1mb" }));
    app.use(express.json({ limit: "1mb" }));

    registerRoutes(app);
    app.use(["/api", "/oauth", "/webhooks"], errorHandler);
    return app;
}
