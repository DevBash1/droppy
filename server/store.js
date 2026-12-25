import { config } from "./config.js";

// Installs and pending OAuth states, behind one async interface with two backends:
//
//   in-memory (default)  zero setup, lost on restart. Good for trying the app.
//   MongoDB              set MONGODB_URI. Survives restarts, shared between processes.
//
// Swapping in Postgres or Redis is another object with these methods.
//
// SECURITY: an installation holds the store's app token, which is a secret. It is
// stored as it is here to keep the sample readable. Encrypt it in production.

// How long a started install may take to come back. A new merchant signs up, sets up
// a store and picks a plan before the callback, so ten minutes is too short.
const PENDING_TTL_MS = 60 * 60 * 1000;

function createMemoryStore() {
    const installs = new Map();
    const pending = new Map();

    // GET /oauth/start is open to anyone, so drop abandoned states.
    const sweep = setInterval(() => {
        for (const [k, v] of pending) {
            if (Date.now() - v.createdAt > PENDING_TTL_MS) pending.delete(k);
        }
    }, 60_000);
    sweep.unref();

    return {
        kind: "in-memory",
        async putPending(state, data) {
            pending.set(String(state), { ...data, createdAt: Date.now() });
        },
        async takePending(state) {
            const v = pending.get(String(state));
            pending.delete(String(state));
            return v && Date.now() - v.createdAt <= PENDING_TTL_MS ? v : null;
        },
        async updateInstallation(shop, fields) {
            const key = String(shop);
            installs.set(key, { ...(installs.get(key) || {}), ...fields, shop: key });
        },
        async getInstallation(shop) {
            return installs.get(String(shop)) || null;
        },
        async listInstallations() {
            return [...installs.values()];
        },
        async removeInstallation(shop) {
            installs.delete(String(shop));
        },
        async close() {
            clearInterval(sweep);
        },
    };
}

async function createMongoStore(uri) {
    // Imported here so the app runs in memory without the package.
    const { MongoClient } = await import("mongodb");
    const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
    await client.connect();

    try {
        const db = client.db(); // the database name comes from the URI path
        const installs = db.collection("installations");
        const pending = db.collection("pending_oauth_states");
        await pending.createIndex(
            { createdAt: 1 },
            { expireAfterSeconds: PENDING_TTL_MS / 1000 },
        );

        return {
            kind: "mongodb",
            async putPending(state, data) {
                await pending.updateOne(
                    { _id: String(state) },
                    { $set: { ...data, createdAt: new Date() } },
                    { upsert: true },
                );
            },
            async takePending(state) {
                const v = await pending.findOneAndDelete({ _id: String(state) });
                if (!v) return null;
                const age = Date.now() - new Date(v.createdAt).getTime();
                return age <= PENDING_TTL_MS ? v : null;
            },
            // Merges, never replaces: a token refresh must not wipe the other fields.
            async updateInstallation(shop, fields) {
                const _id = String(shop);
                await installs.updateOne({ _id }, { $set: { ...fields, shop: _id } }, { upsert: true });
            },
            async getInstallation(shop) {
                return installs.findOne({ _id: String(shop) });
            },
            async listInstallations() {
                return installs.find({}).toArray();
            },
            async removeInstallation(shop) {
                await installs.deleteOne({ _id: String(shop) });
            },
            async close() {
                await client.close();
            },
        };
    } catch (err) {
        await client.close().catch(() => {});
        throw err;
    }
}

let backend = createMemoryStore();

// Pick the backend at startup. A long-lived host falls back to memory so the app still
// runs. Serverless throws instead: instances share no memory, so installs would vanish
// between requests, and a clear boot error is easier to fix than that.
export async function initStore() {
    if (config.mongoUri) {
        try {
            backend = await createMongoStore(config.mongoUri);
            return backend.kind;
        } catch (err) {
            if (config.isServerless) {
                throw new Error(`[store] MongoDB init failed (${err.message}). Fix MONGODB_URI and redeploy.`);
            }
            console.warn(`[store] MongoDB init failed (${err.message}). Using memory: installs will be lost on restart.`);
        }
    } else if (config.isServerless) {
        throw new Error("[store] MONGODB_URI is required on a serverless deployment. Add it and redeploy.");
    }
    backend = createMemoryStore();
    return backend.kind;
}

export const store = {
    putPending: (...a) => backend.putPending(...a),
    takePending: (...a) => backend.takePending(...a),
    updateInstallation: (...a) => backend.updateInstallation(...a),
    getInstallation: (...a) => backend.getInstallation(...a),
    listInstallations: (...a) => backend.listInstallations(...a),
    removeInstallation: (...a) => backend.removeInstallation(...a),
    close: (...a) => backend.close(...a),
};
