// Monetary values use poisha internally and BDT at the courier boundary.
export function phone(value) {
  const digits = String(value ?? "").replace(/\D/g, "");
  return digits ? "0" + digits.slice(-10) : "";
}
export function parcel(order, cod, date = new Date()) {
  const a = order.billingAddress ?? {};
  const prefix =
    date.toISOString().slice(2, 7).replace("-", "") + date.getUTCDate();
  return {
    invoice: prefix + "-" + (order.metadata?.originalId || order.id),
    recipient_name: [a.firstName, a.lastName].join(" "),
    recipient_phone: phone(a.phone),
    recipient_address:
      (a.line1 || "") + "," + (a.city || "") + "-" + (a.postalCode || ""),
    cod_amount: (cod ?? order.total.amount) / 100,
    note: "",
  };
}

const reply = (data, status = 200) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
const fail = (error, status = 400) => reply({ error }, status);
const statusOK = (s) => typeof s === "string" && /^[\w -]{1,80}$/.test(s);

export async function webhook(req, env, settings = async () => ({})) {
  if (
    req.method !== "POST" ||
    !env.SF_TOKEN ||
    req.headers.get("Authorization") !== "Bearer " + env.SF_TOKEN
  )
    return fail("Unauthorized", 401);
  const s = await settings();
  if (s.courier === false || s.updates === false)
    return fail("Updates disabled", 403);
  const body = await req.json().catch(() => null);
  const id = String(body?.consignment_id || body?.tracking_code || "");
  if (!id || !statusOK(body?.status))
    return fail("Missing or invalid courier update");
  const result = await env.DB.prepare(
    `UPDATE steadfast_parcels SET delivery_status=?,updated=CURRENT_TIMESTAMP
    WHERE order_id=(SELECT order_id FROM steadfast_parcels
    WHERE consignment_id=? OR (tracking_code=? AND ?=0)
    ORDER BY tracking_code=? DESC LIMIT 1)`,
  )
    .bind(body.status, id, id, body.consignment_id ? 1 : 0, id)
    .run();
  return result.meta.changes
    ? reply({ success: true })
    : fail("Unknown parcel", 404);
}

class CourierError extends Error {}
async function api(env, path, body) {
  const res = await fetch("https://portal.packzy.com/api/v1/" + path, {
    method: body ? "POST" : "GET",
    redirect: "manual",
    headers: {
      "User-Agent": "DashCommerce-Steadfast/0.1.0",
      Accept: "application/json",
      "Api-Key": env.SF_KEY,
      "Secret-Key": env.SF_SECRET,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(path.startsWith("fraud_check") ? 45000 : 30000),
  });
  const data = await res.json().catch(() => null);
  if (
    !body &&
    (!res.ok || !data || (data.status != null && Number(data.status) !== 200))
  ) {
    const code = Number(data?.status);
    throw new CourierError(
      "Steadfast HTTP " +
        res.status +
        (code ? " · API " + code : !data ? " · No JSON response" : ""),
    );
  }
  if (!res.ok || (data.status != null && Number(data.status) !== 200)) {
    if (
      body &&
      ([400, 401, 403, 422].includes(res.status) ||
        (res.ok && Number(data?.status) === 400 && data?.errors)) &&
      !data?.consignment
    )
      return null;
    throw Error("Courier request failed");
  }
  return data;
}
const ordersSQL = `SELECT p.id,p.data,s.* FROM _plugin_storage p LEFT JOIN steadfast_parcels s ON s.order_id=p.id
 WHERE p.plugin_id='dashcommerce' AND p.collection='orders'`;
function view(row, s) {
  const o = JSON.parse(row.data);
  const test = !!o.metadata?.preview || /^TEST-/i.test(o.orderNumber);
  const defaultCOD =
    s.codRule === "zero"
      ? 0
      : s.codRule === "shipping"
        ? Math.max(0, o.total.amount - (o.shippingTotal?.amount || 0))
        : null;
  const payload = parcel(
    o,
    row.cod ?? (row.state === "sent" ? null : defaultCOD),
  );
  const eligible =
    s.courier !== false &&
    !test &&
    ["processing", "pending", "on-hold"].includes(o.status) &&
    o.currency === "BDT" &&
    payload.recipient_name.trim() &&
    o.billingAddress?.line1 &&
    /^0\d{10}$/.test(payload.recipient_phone) &&
    (!row.state || row.state === "ready");
  return {
    id: row.id,
    number: o.orderNumber,
    status: o.status,
    date: o.createdAt,
    eligible: !!eligible,
    test,
    total: o.total.amount,
    subtotal: o.subtotal?.amount,
    shipping: o.shippingTotal?.amount,
    ...payload,
    invoice: row.invoice || payload.invoice,
    state: row.state || "ready",
    cid: row.consignment_id,
    tracking: row.tracking_code,
    delivery: row.delivery_status,
    score: row.score,
  };
}

export async function admin(req, env, authorize, settings = async () => ({})) {
  if (
    req.method !== "POST" ||
    req.headers.get("Origin") !== new URL(req.url).origin ||
    req.headers.get("Content-Type") !== "application/json" ||
    !(await authorize())
  )
    return fail("Sign in as an EmDash administrator.", 403);
  try {
    const db = env.DB,
      s = await settings();
    const { action, id, cod, review } = await req.json();
    if (action === "list") {
      const rows = await db
        .prepare(
          ordersSQL + " ORDER BY json_extract(p.data,'$.createdAt') DESC",
        )
        .all();
      return reply({
        orders: rows.results.map((row) => view(row, s)),
        enabled: s.courier !== false,
        invoice: {
          title: s.invoiceTitle || s.name,
          note: s.invoiceNote,
          logo: s.invoiceLogo ? s.logo : "",
          phone: s.phone,
          address: s.address,
          rule: s.codRule,
        },
      });
    }
    if (s.courier === false && action !== "items")
      return fail("Courier disabled in shop settings", 403);
    if (!env.SF_KEY || !env.SF_SECRET)
      return fail("Missing courier credentials", 503);
    if (action === "balance") {
      const data = await api(env, "get_balance");
      if (data.current_balance == null)
        throw new CourierError("No balance returned by Steadfast.");
      return reply({ balance: data.current_balance });
    }
    const row = await db
      .prepare(ordersSQL + " AND p.id=?")
      .bind(id)
      .first();
    if (!row) return fail("Order not found", 404);
    const o = view(row, s);
    if (action === "items") {
      const rows = await db
        .prepare(
          `SELECT json_extract(data,'$.name') name,json_extract(data,'$.quantity') quantity,
        json_extract(data,'$.lineSubtotal.amount') amount FROM _plugin_storage WHERE plugin_id='dashcommerce'
        AND collection='order_items' AND json_extract(data,'$.orderId')=?`,
        )
        .bind(id)
        .all();
      return reply({ items: rows.results });
    }
    if (o.test) return fail("Preview orders cannot use Steadfast.");
    const update = (fields, ...args) =>
      db
        .prepare(
          "UPDATE steadfast_parcels SET " +
            fields +
            ",updated=CURRENT_TIMESTAMP WHERE order_id=?",
        )
        .bind(...args, id)
        .run();
    if (action === "status" && o.cid) {
      const data = await api(env, "status_by_cid/" + encodeURIComponent(o.cid));
      if (!statusOK(data.delivery_status)) throw Error();
      await update("delivery_status=?", data.delivery_status);
      return reply({ delivery: data.delivery_status });
    }
    if (action === "score" && /^0\d{10}$/.test(o.recipient_phone)) {
      const data = await api(env, "fraud_check/score/" + o.recipient_phone);
      const ratio = data.delivery_ratio ?? data.success_ratio;
      if (ratio == null || !/^\d+(\.\d+)?%?$/.test(String(ratio)))
        throw Error();
      const score = String(ratio).replace(/%$/, "") + "%";
      await db
        .prepare(
          "INSERT INTO steadfast_parcels(order_id,score) VALUES(?,?) ON CONFLICT(order_id) DO UPDATE SET score=excluded.score",
        )
        .bind(id, score)
        .run();
      return reply({
        score,
        volume: data.volume_range ?? data.total_parcels ?? data.total_reports,
        delivered: data.delivered_count ?? data.total_delivered,
      });
    }
    if (
      !o.eligible ||
      !["save", "send"].includes(action) ||
      !Number.isSafeInteger(cod) ||
      cod < 0
    )
      return fail("Order or COD is ineligible. Refresh and review.", 409);
    const payload = parcel(JSON.parse(row.data), cod);
    if (
      action === "send" &&
      Object.entries(payload).some(([k, v]) => review?.[k] !== v)
    )
      return fail("Details changed. Review again.", 409);
    // Only one concurrent request can claim the order, even across Workers.
    const claim = await db
      .prepare(
        `INSERT INTO steadfast_parcels(order_id,cod,state,invoice)
      VALUES(?,?,?,?) ON CONFLICT(order_id) DO UPDATE SET cod=excluded.cod,state=excluded.state,
      invoice=excluded.invoice,updated=CURRENT_TIMESTAMP WHERE state='ready' AND consignment_id IS NULL`,
      )
      .bind(
        id,
        cod,
        action === "send" ? "sending" : "ready",
        action === "send" ? payload.invoice : null,
      )
      .run();
    if (!claim.meta.changes) return fail("Already submitted", 409);
    if (action === "save") return reply({ saved: true });
    try {
      const data = await api(env, "create_order", payload);
      if (!data) {
        await update("state='ready',invoice=NULL");
        return fail(
          "Steadfast rejected the booking. Check the details and credentials.",
          422,
        );
      }
      const c = data.consignment;
      if (Number(data.status) !== 200 || !c?.consignment_id) throw Error();
      await update(
        "state='sent',consignment_id=?,tracking_code=?,delivery_status=?",
        String(c.consignment_id),
        c.tracking_code || null,
        c.status || null,
      );
      return reply({ cid: String(c.consignment_id) });
    } catch {
      return fail(
        "Booking uncertain. Check invoice " +
          payload.invoice +
          " in Steadfast before reconciling. Resubmission locked.",
        502,
      );
    }
  } catch (e) {
    if (e instanceof CourierError) return fail(e.message, 502);
    return fail(
      e.name + " during request. Check the courier connection and refresh.",
      502,
    );
  }
}
