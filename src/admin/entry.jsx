import React, { useState, useEffect } from "react";
import { apiFetch, API_BASE } from "@emdash-cms/admin";
import { id } from "../plugin.js";
import { printInvoices } from "./print.js";
import { style } from "./style.js";

async function call(action, body = {}, route = "parcels") {
  const res = await apiFetch(API_BASE + "/plugins/" + id + "/" + route, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...body }),
  });
  const data = await res.json();
  if (!res.ok)
    throw Error(data.error?.message || data.error || "Courier request failed");
  return data.data ?? data;
}
const money = (v) => "৳" + (v / 100).toFixed(2);
const ruleNames = {
  full: "Full order total",
  shipping: "Total less shipping",
  zero: "Zero",
};
function Settings({ config, reload, run }) {
  const [form, set] = useState(config.values);
  const update = (k, v) => set((prev) => ({ ...prev, [k]: v }));
  const toggle = (k, label) => (
    <label>
      <input
        type="checkbox"
        checked={form[k]}
        onChange={(e) => update(k, e.target.checked)}
      />{" "}
      {label}
    </label>
  );
  return (
    <details className="sf-box">
      <summary>Settings and connection</summary>
      <p>
        API keys {config.configured ? "configured" : "missing"} · Webhook token{" "}
        {config.webhook ? "configured" : "missing"}. Update credentials in
        Worker secrets.
      </p>
      <div className="sf-actions">
        {toggle("courier", "Enable courier")}
        {toggle("updates", "Accept authenticated updates")}
        {toggle("invoiceLogo", "Print store logo when available")}
      </div>
      <label>
        Default COD{" "}
        <select
          value={form.codRule}
          onChange={(e) => update("codRule", e.target.value)}
        >
          {Object.entries(ruleNames).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label>
        Invoice heading{" "}
        <input
          value={form.invoiceTitle}
          maxLength={500}
          onChange={(e) => update("invoiceTitle", e.target.value)}
        />
      </label>
      <label>
        Invoice footer{" "}
        <textarea
          value={form.invoiceNote}
          maxLength={3000}
          onChange={(e) => update("invoiceNote", e.target.value)}
        />
      </label>
      <button
        onClick={() =>
          run(async () => {
            await call(
              "save",
              { revision: config.revision, values: form },
              "settings",
            );
            await reload();
            return "Settings saved.";
          })
        }
      >
        Save settings
      </button>
    </details>
  );
}
function Parcels() {
  const [data, setData] = useState(null),
    [config, setConfig] = useState(null);
  const [filter, search] = useState(""),
    [focus, selectOrder] = useState(() =>
      new URLSearchParams(location.search).get("order"),
    );
  const [selected, select] = useState([]),
    [draft, edit] = useState({}),
    [busy, setBusy] = useState(false),
    [notice, say] = useState("");
  const [status, show] = useState("all");
  const run = async (task) => {
    if (busy) return;
    setBusy(true);
    say("");
    try {
      say((await task()) || "");
    } catch (e) {
      say(e.message);
    } finally {
      setBusy(false);
    }
  };
  const load = async () => {
    const [result, prefs] = await Promise.all([
      call("list"),
      call("load", {}, "settings"),
    ]);
    setData(result);
    setConfig(prefs);
  };
  useEffect(() => {
    run(load);
  }, []);
  if (!data)
    return <p role="status">{notice || "Loading Steadfast orders…"}</p>;
  const { orders, invoice, enabled } = data;
  const classify = (o) =>
    o.state === "sending"
      ? "locked"
      : o.cid
        ? "sent"
        : o.eligible
          ? "ready"
          : "other";
  const visible = orders.filter(
    (o) =>
      (!focus || focus === o.id) &&
      (status === "all" || classify(o) === status) &&
      [
        o.number,
        o.recipient_name,
        o.recipient_phone,
        o.cid,
        o.tracking,
        o.delivery,
      ]
        .join(" ")
        .toLowerCase()
        .includes(filter.trim().toLowerCase()),
  );
  const marked = visible.filter((o) => selected.includes(o.id));
  const amount = (o) => {
    const text = String(draft[o.id] ?? o.cod_amount);
    if (
      !/^\d+(\.\d{1,2})?$/.test(text) ||
      !Number.isSafeInteger(Math.round(Number(text) * 100))
    )
      throw Error("Enter a valid COD for " + o.number);
    return Math.round(Number(text) * 100);
  };
  const print = (rows) => run(() => printInvoices(rows, invoice, amount, call));
  const send = (rows) =>
    run(async () => {
      const requests = rows.map((o) => {
        if (!o.eligible) throw Error(o.number + " is unavailable for booking.");
        const { invoice, recipient_name, recipient_phone, recipient_address } =
          o;
        const cod = amount(o);
        return {
          id: o.id,
          cod,
          review: {
            invoice,
            recipient_name,
            recipient_phone,
            recipient_address,
            cod_amount: cod / 100,
            note: "",
          },
        };
      });
      for (const { review: p } of requests) {
        if (
          !confirm(
            [
              "Review live parcel " + p.invoice,
              p.recipient_name,
              p.recipient_phone,
              p.recipient_address,
              "Collect ৳" + p.cod_amount,
              "Have you checked for prior bookings and verified any advance?",
            ].join("\n"),
          )
        )
          return;
      }
      if (
        !confirm("Book " + rows.length + " real parcel(s) with Steadfast now?")
      )
        return;
      const results = [];
      for (const item of requests) {
        try {
          results.push(
            item.review.invoice +
              " · Consignment " +
              (await call("send", item)).cid,
          );
        } catch (e) {
          results.push(item.review.invoice + " · " + e.message);
          break;
        }
      }
      select([]);
      await load();
      return results.join("\n");
    });
  return (
    <div className="sf-panel">
      <style>{style}</style>
      <fieldset disabled={busy}>
        <div className="sf-actions">
          <h2>Steadfast Courier</h2>
          <button onClick={() => run(load)}>Refresh</button>
          {enabled && (
            <button
              onClick={() =>
                run(async () => "Balance ৳" + (await call("balance")).balance)
              }
            >
              Check balance
            </button>
          )}
        </div>
        <div role="status">{busy ? "Working…" : notice}</div>
        <Settings
          key={config.revision}
          config={config}
          reload={load}
          run={run}
        />
        <p>
          {enabled
            ? "Default COD · " +
              ruleNames[invoice.rule] +
              ". Saved amounts take priority. Verify advances and prior bookings before dispatch. Sending books real parcels."
            : "Steadfast is disabled. Existing shipments remain visible."}
        </p>
        <div className="sf-actions">
          {Object.entries({
            all: "All orders",
            ready: "Ready",
            sent: "Booked",
            locked: "Needs review",
            other: "Other",
          }).map(([v, label]) => (
            <button
              key={v}
              aria-pressed={!focus && status === v}
              onClick={() => {
                selectOrder(null);
                show(v);
                search("");
              }}
            >
              {label} ·{" "}
              {v === "all"
                ? orders.length
                : orders.filter((o) => classify(o) === v).length}
            </button>
          ))}
        </div>
        <div className="sf-actions">
          <input
            type="search"
            aria-label="Find order"
            placeholder="Order, phone, status or name"
            value={filter}
            onChange={(e) => {
              selectOrder(null);
              search(e.target.value);
            }}
          />
          <button disabled={!marked.length} onClick={() => print(marked)}>
            Print selected
          </button>
          {enabled && (
            <button
              className="sf-primary"
              disabled={!marked.length}
              onClick={() => send(marked)}
            >
              Review selected ({marked.length})
            </button>
          )}
        </div>
        {!visible.length && <p>No matching orders.</p>}
        {visible.map((o) => {
          const { id } = o;
          return (
            <article key={id} className="sf-box">
              <div>
                <label>
                  <input
                    type="checkbox"
                    checked={selected.includes(id)}
                    onChange={(e) =>
                      select(
                        e.target.checked
                          ? [...selected, id]
                          : selected.filter((k) => k !== id),
                      )
                    }
                  />{" "}
                  <strong>{o.number}</strong> · {o.status}
                </label>
                <p>
                  {o.date?.slice(0, 10)} · Total {money(o.total)} · Shipping{" "}
                  {money(o.shipping ?? 0)}
                </p>
                <b>{o.recipient_name}</b> · {o.recipient_phone}
                <p>{o.recipient_address}</p>
                <details>
                  <summary>Customer order history</summary>
                  {orders
                    .filter(
                      (p) =>
                        o.recipient_phone &&
                        p.recipient_phone === o.recipient_phone,
                    )
                    .map((p) => (
                      <p key={p.id}>
                        {p.number} · {p.status} · {p.delivery || p.state}
                      </p>
                    ))}
                </details>
              </div>
              <div>
                <div className="sf-actions">
                  <label>
                    COD ৳{" "}
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      disabled={!o.eligible}
                      value={
                        o.eligible ? (draft[id] ?? o.cod_amount) : o.cod_amount
                      }
                      onChange={(e) => edit({ ...draft, [id]: e.target.value })}
                    />
                  </label>
                  {o.eligible && (
                    <>
                      <button
                        onClick={() =>
                          run(async () => {
                            await call("save", { id, cod: amount(o) });
                            await load();
                            return o.number + " COD saved.";
                          })
                        }
                      >
                        Save
                      </button>
                      <button className="sf-primary" onClick={() => send([o])}>
                        Send to Steadfast
                      </button>
                    </>
                  )}
                  {enabled && o.cid && (
                    <button
                      onClick={() =>
                        run(async () => {
                          await call("status", { id });
                          await load();
                        })
                      }
                    >
                      Refresh status
                    </button>
                  )}
                </div>
                <p>
                  {o.cid
                    ? "Consignment " +
                      o.cid +
                      " · " +
                      (o.delivery || "Sent") +
                      " " +
                      (o.tracking || "")
                    : o.state === "sending"
                      ? "Booking locked. Reconcile invoice " + o.invoice
                      : o.eligible
                        ? "Ready for review"
                        : "Booking unavailable"}
                </p>
                <div className="sf-actions">
                  <button onClick={() => print([o])}>Print invoice</button>
                  {enabled && !o.test && (
                    <button
                      title="Shares the billing phone with Steadfast"
                      onClick={() =>
                        run(async () => {
                          const r = await call("score", { id });
                          await load();
                          return (
                            o.number +
                            " · Delivery " +
                            r.score +
                            " · Parcels " +
                            (r.volume ?? "—") +
                            " · Delivered " +
                            (r.delivered ?? "—")
                          );
                        })
                      }
                    >
                      Check score
                    </button>
                  )}
                  {o.score && <strong>{o.score} delivered</strong>}
                </div>
              </div>
            </article>
          );
        })}
      </fieldset>
    </div>
  );
}
export const pages = { "/parcels": Parcels };
export const widgets = {};
