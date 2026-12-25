import http from "http";
import path from "path";
import { fileURLToPath } from "url";
import { config, redirectUri, warnMissingConfig } from "./config.js";
import { createApp } from "./app.js";
import { store, initStore } from "./store.js";
import { initDb } from "./droppy/db.js";
import { serveFrontend } from "./frontend.js";

// Entry point for one long-lived Node process: local dev, Render, Fly, a VM. The API,
// the install, the webhooks and the front end share one port.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

warnMissingConfig();
const storage = await initStore();
await initDb();

const app = createApp();
const server = http.createServer(app);
await serveFrontend(app, { root, server, isProd: config.isProd });

server.listen(config.port, () => {
    console.log(`\n  App            http://localhost:${config.port}`);
    console.log(`  Storage        ${storage}`);
    console.log(`  Redirect URI   ${redirectUri}`);
    console.log(`  Webhooks       ${config.appBaseUrl}/webhooks\n`);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => {
        server.close();
        store.close().finally(() => process.exit(0));
    });
}
