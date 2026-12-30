import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { admin, webhook, parcel, phone } from "../src/service.js";
const origin = "https://shop.example";
const order = {
  id: "woo-87",
  orderNumber: "WC-87",
  metadata: { originalId: "87" },
  status: "processing",
  currency: "BDT",
  total: { amount: 40320 },
  billingAddress: {
    phone: "+880 1700-000000",
    firstName: "Test",
    lastName: "Customer",
    line1: "Road",
    city: "Dhaka",
    postalCode: "1000",
  },
};
function setup(o = order) {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync("migrations/001-parcels.sql", "utf8"));
  db.exec("CREATE TABLE _plugin_storage(plugin_id,collection,id,data)");
  db.prepare(
    "INSERT INTO _plugin_storage VALUES('dashcommerce','orders',?,?)",
  ).run(o.id, JSON.stringify(o));
  const env = {
    SF_KEY: "test",
    SF_SECRET: "test",
    SF_TOKEN: "hook",
    DB: {
      prepare(sql) {
        const p = db.prepare(sql);
        let args = [];
        return {
          bind(...a) {
            args = a;
            return this;
          },
          first: () => p.get(...args),
          all: () => ({ results: p.all(...args) }),
          run: () => ({ meta: p.run(...args) }),
        };
      },
    },
  };
  const call = (action, allow = true, from = origin) =>
    admin(
      new Request(origin + "/api/steadfast", {
        method: "POST",
        headers: { Origin: from, "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          id: o.id,
          cod: 0,
          review: parcel(o, 0),
        }),
      }),
      env,
      () => allow,
    );
  const hook = (token, params) =>
    webhook(
      new Request(origin + "/api/steadfast/webhook", {
        method: "POST",
        headers: { Authorization: "Bearer " + token },
        body: JSON.stringify(params),
      }),
      env,
    );
  return {
    call,
    hook,
    list: async () => (await (await call("list")).json()).orders[0],
  };
}
test("WP recipient, UTC invoice, COD and note settings", () => {
  for (const n of ["01700000000", "1700000000", "+8801700000000"])
    assert.equal(phone(n), "01700000000");
  assert.deepEqual(
    parcel(
      { ...order, customerNote: "omit" },
      null,
      new Date("2026-03-04T00:00Z"),
    ),
    {
      invoice: "26034-87",
      recipient_name: "Test Customer",
      recipient_phone: "01700000000",
      recipient_address: "Road,Dhaka-1000",
      note: "",
      cod_amount: 403.2,
    },
  );
});
test("authorization, origin and test order restrictions", async () => {
  const { call } = setup({ ...order, metadata: { preview: true } });
  assert.equal((await call("list", false)).status, 403);
  assert.equal((await call("list", true, "https://other.example")).status, 403);
  assert.equal((await call("send")).status, 400);
  assert.equal((await call("score")).status, 400);
});
test("zero COD, concurrent booking, status, webhook and legacy score", async (t) => {
  const { call, list, hook } = setup();
  let bookings = 0;
  t.mock.method(globalThis, "fetch", async (url, opts) => {
    if (url.endsWith("/create_order")) {
      bookings++;
      assert.equal(JSON.parse(opts.body).cod_amount, 0);
      return Response.json({
        status: 200,
        consignment: { consignment_id: 12, tracking_code: "T12" },
      });
    }
    if (url.endsWith("/status_by_cid/12"))
      return Response.json({ status: 200, delivery_status: "pending" });
    if (url.endsWith("/fraud_check/score/01700000000"))
      return Response.json({ success_ratio: "80%" });
    throw Error();
  });
  assert.ok((await call("save")).ok);
  assert.equal((await list()).cod_amount, 0);
  assert.deepEqual(
    (await Promise.all([call("send"), call("send")]))
      .map((r) => r.status)
      .sort(),
    [200, 409],
  );
  assert.equal(bookings, 1);
  assert.ok((await call("status")).ok);
  assert.equal((await list()).delivery, "pending");
  assert.equal(
    (await hook("bad", { consignment_id: 12, status: "lost" })).status,
    401,
  );
  assert.ok(
    (await hook("hook", { tracking_code: "T12", status: "delivered" })).ok,
  );
  assert.equal((await list()).delivery, "delivered");
  assert.ok((await call("score")).ok);
  assert.equal((await list()).score, "80%");
});
test("timeout prevents duplicate dispatch", async (t) => {
  t.mock.method(globalThis, "fetch", async () => {
    throw Error();
  });
  const { call } = setup();
  assert.equal((await call("send")).status, 502);
  assert.equal((await call("send")).status, 409);
});
test("Steadfast validation error permits correction", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      status: 400,
      errors: { recipient_address: ["Invalid address"] },
    }),
  );
  const { call, list } = setup();
  assert.equal((await call("send")).status, 422);
  assert.equal((await list()).eligible, true);
});
