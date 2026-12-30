import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { steadfast, version } from "../src/plugin.js";
import { getConfig, saveConfig, publicConfig } from "../src/config.js";
import { handleWebhook } from "../src/webhook.js";

function fixture() {
  const db = new DatabaseSync(":memory:");
  db.exec(
    "CREATE TABLE options(name TEXT PRIMARY KEY,value TEXT,revision TEXT)",
  );
  db.exec(
    readFileSync("migrations/001-parcels.sql", "utf8").replaceAll(
      "steadfast_parcels",
      "existing_shipments",
    ),
  );
  db.exec(
    "INSERT INTO existing_shipments(order_id,state,consignment_id) VALUES('example','sent','500')",
  );
  db.prepare("INSERT INTO options VALUES(?,?,'7')").run(
    "example:settings",
    JSON.stringify({ name: "Demo", unrelated: "private" }),
  );
  return {
    DB: {
      prepare(sql) {
        const statement = db.prepare(sql);
        return {
          bind(...args) {
            return {
              first: () => statement.get(...args),
              run: () => ({ meta: statement.run(...args) }),
            };
          },
        };
      },
    },
    db,
    SF_TOKEN: "test-only",
  };
}
test("native metadata and restricted destinations", () => {
  const plugin = steadfast();
  assert.equal(plugin.format, "native");
  assert.equal(
    version,
    JSON.parse(readFileSync("package.json", "utf8")).version,
  );
  assert.deepEqual(plugin.allowedHosts, ["portal.packzy.com"]);
  assert.throws(() => steadfast({ table: "invalid name" }));
});
test("settings save preserves unrelated host fields and rejects stale revisions", async () => {
  const { DB } = fixture(),
    key = "example:settings";
  const config = publicConfig(await getConfig(DB, key));
  assert.equal(config.values.unrelated, undefined);
  config.values.codRule = "zero";
  assert.equal((await saveConfig(DB, key, config)).status, 200);
  assert.equal((await saveConfig(DB, key, config)).status, 409);
  const current = await getConfig(DB, key);
  assert.equal(current.settings.unrelated, "private");
  assert.equal(current.settings.codRule, "zero");
  assert.equal(current.revision, "8");
});
test("existing consignment receives authenticated update and retains booking lock", async () => {
  const env = fixture();
  const options = {
    table: "existing_shipments",
    settingsKey: "example:settings",
  };
  function event(token) {
    return handleWebhook(
      new Request("https://shop.example/courier", {
        method: "POST",
        headers: { Authorization: "Bearer " + token },
        body: JSON.stringify({ consignment_id: 500, status: "delivered" }),
      }),
      env,
      options,
    );
  }
  assert.equal((await event("invalid")).status, 401);
  assert.equal((await event("test-only")).status, 200);
  const row = env.db.prepare("SELECT * FROM existing_shipments").get();
  assert.equal(row.state, "sent");
  assert.equal(row.delivery_status, "delivered");
});

import { parsedRequest } from "../src/request.js";
test("native routes use parsed input even when bodyUsed is false", async () => {
  const request = new Request("https://shop.example/api", {
    method: "POST",
    headers: {
      Origin: "https://shop.example",
      "Content-Type": "application/json",
    },
  });
  assert.equal(request.bodyUsed, false);
  const input = { action: "list" };
  assert.deepEqual(await parsedRequest({ request, input }).json(), input);
});
