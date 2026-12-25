import { test } from "node:test";
import assert from "node:assert/strict";

process.env.SALESIVE_CLIENT_ID = "app_test";

const { buildAuthorizeUrl } = await import("../server/salesive.js");

globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({
        authorization_endpoint: "https://app.salesive.test/apps/authorize",
    }),
});

const build = async (prompt) =>
    new URL(
        await buildAuthorizeUrl({ codeChallenge: "c", state: "s", prompt }),
    ).searchParams;

test("prompt=create is forwarded", async () => {
    assert.equal((await build("create")).get("prompt"), "create");
});

test("no prompt, or any other value, is left off", async () => {
    assert.equal((await build(undefined)).has("prompt"), false);
    assert.equal((await build("consent")).has("prompt"), false);
});
