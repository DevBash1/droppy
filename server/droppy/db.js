import { config } from "../config.js";

// What each store imported, and the markup it used last. In memory or MongoDB.
//   droppy_imports   { shop, url, source, productId, name, image, price, at }
//   droppy_settings  { _id: shop, markup }

function createMemoryBackend() {
    let imports = [];
    const settings = new Map();
    return {
        async addImport(shop, data) {
            imports.unshift({ ...data, shop, at: new Date() });
        },
        async listImports(shop) {
            return imports.filter((i) => i.shop === shop).slice(0, 50);
        },
        async findImport(shop, url) {
            return imports.find((i) => i.shop === shop && i.url === url) || null;
        },
        async getSettings(shop) {
            return settings.get(shop) || {};
        },
        async saveSettings(shop, fields) {
            settings.set(shop, { ...(settings.get(shop) || {}), ...fields });
        },
        async eraseShop(shop) {
            imports = imports.filter((i) => i.shop !== shop);
            settings.delete(shop);
        },
        async close() {},
    };
}

async function createMongoBackend(uri) {
    const { MongoClient } = await import("mongodb");
    const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
    await client.connect();
    const imports = client.db().collection("droppy_imports");
    const settings = client.db().collection("droppy_settings");
    await imports.createIndex({ shop: 1, at: -1 });
    await imports.createIndex({ shop: 1, url: 1 });
    return {
        async addImport(shop, data) {
            await imports.insertOne({ ...data, shop, at: new Date() });
        },
        listImports: (shop) => imports.find({ shop }, { projection: { _id: 0, shop: 0 } }).sort({ at: -1 }).limit(50).toArray(),
        findImport: (shop, url) => imports.findOne({ shop, url }, { sort: { at: -1 } }),
        async getSettings(shop) {
            return (await settings.findOne({ _id: shop })) || {};
        },
        async saveSettings(shop, fields) {
            await settings.updateOne({ _id: shop }, { $set: fields }, { upsert: true });
        },
        async eraseShop(shop) {
            await Promise.all([imports.deleteMany({ shop }), settings.deleteOne({ _id: shop })]);
        },
        close: () => client.close(),
    };
}

let backend = createMemoryBackend();

export async function initDb() {
    if (!config.mongoUri) return;
    try {
        backend = await createMongoBackend(config.mongoUri);
    } catch (err) {
        if (config.isServerless) throw err;
        console.warn(`[droppy] MongoDB init failed (${err.message}). Using memory.`);
    }
}

export const db = new Proxy({}, { get: (_, name) => (...args) => backend[name](...args) });
