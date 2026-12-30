import { Fragment, jsx, jsxs } from "react/jsx-runtime";
import React, { useState, useEffect } from "react";
import { apiFetch, API_BASE } from "@emdash-cms/admin";
import { id } from "../plugin.js";
import { printInvoices } from "./print.js";
import { style } from "./style.js";
async function call(action, body = {}, route = "parcels") {
  const res = await apiFetch(API_BASE + "/plugins/" + id + "/" + route, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, ...body })
  });
  const data = await res.json();
  if (!res.ok)
    throw Error(data.error?.message || data.error || "Courier request failed");
  return data.data ?? data;
}
const money = (v) => "\u09F3" + (v / 100).toFixed(2);
const ruleNames = {
  full: "Full order total",
  shipping: "Total less shipping",
  zero: "Zero"
};
function Settings({ config, reload, run }) {
  const [form, set] = useState(config.values);
  const update = (k, v) => set((prev) => ({ ...prev, [k]: v }));
  const toggle = (k, label) => /* @__PURE__ */ jsxs("label", { children: [
    /* @__PURE__ */ jsx(
      "input",
      {
        type: "checkbox",
        checked: form[k],
        onChange: (e) => update(k, e.target.checked)
      }
    ),
    " ",
    label
  ] });
  return /* @__PURE__ */ jsxs("details", { className: "sf-box", children: [
    /* @__PURE__ */ jsx("summary", { children: "Settings and connection" }),
    /* @__PURE__ */ jsxs("p", { children: [
      "API keys ",
      config.configured ? "configured" : "missing",
      " \xB7 Webhook token",
      " ",
      config.webhook ? "configured" : "missing",
      ". Update credentials in Worker secrets."
    ] }),
    /* @__PURE__ */ jsxs("div", { className: "sf-actions", children: [
      toggle("courier", "Enable courier"),
      toggle("updates", "Accept authenticated updates"),
      toggle("invoiceLogo", "Print store logo when available")
    ] }),
    /* @__PURE__ */ jsxs("label", { children: [
      "Default COD",
      " ",
      /* @__PURE__ */ jsx(
        "select",
        {
          value: form.codRule,
          onChange: (e) => update("codRule", e.target.value),
          children: Object.entries(ruleNames).map(([value, label]) => /* @__PURE__ */ jsx("option", { value, children: label }, value))
        }
      )
    ] }),
    /* @__PURE__ */ jsxs("label", { children: [
      "Invoice heading",
      " ",
      /* @__PURE__ */ jsx(
        "input",
        {
          value: form.invoiceTitle,
          maxLength: 500,
          onChange: (e) => update("invoiceTitle", e.target.value)
        }
      )
    ] }),
    /* @__PURE__ */ jsxs("label", { children: [
      "Invoice footer",
      " ",
      /* @__PURE__ */ jsx(
        "textarea",
        {
          value: form.invoiceNote,
          maxLength: 3e3,
          onChange: (e) => update("invoiceNote", e.target.value)
        }
      )
    ] }),
    /* @__PURE__ */ jsx(
      "button",
      {
        onClick: () => run(async () => {
          await call(
            "save",
            { revision: config.revision, values: form },
            "settings"
          );
          await reload();
          return "Settings saved.";
        }),
        children: "Save settings"
      }
    )
  ] });
}
function Parcels() {
  const [data, setData] = useState(null), [config, setConfig] = useState(null);
  const [filter, search] = useState(""), [focus, selectOrder] = useState(
    () => new URLSearchParams(location.search).get("order")
  );
  const [selected, select] = useState([]), [draft, edit] = useState({}), [busy, setBusy] = useState(false), [notice, say] = useState("");
  const [status, show] = useState("all");
  const run = async (task) => {
    if (busy) return;
    setBusy(true);
    say("");
    try {
      say(await task() || "");
    } catch (e) {
      say(e.message);
    } finally {
      setBusy(false);
    }
  };
  const load = async () => {
    const [result, prefs] = await Promise.all([
      call("list"),
      call("load", {}, "settings")
    ]);
    setData(result);
    setConfig(prefs);
  };
  useEffect(() => {
    run(load);
  }, []);
  if (!data)
    return /* @__PURE__ */ jsx("p", { role: "status", children: notice || "Loading Steadfast orders\u2026" });
  const { orders, invoice, enabled } = data;
  const classify = (o) => o.state === "sending" ? "locked" : o.cid ? "sent" : o.eligible ? "ready" : "other";
  const visible = orders.filter(
    (o) => (!focus || focus === o.id) && (status === "all" || classify(o) === status) && [
      o.number,
      o.recipient_name,
      o.recipient_phone,
      o.cid,
      o.tracking,
      o.delivery
    ].join(" ").toLowerCase().includes(filter.trim().toLowerCase())
  );
  const marked = visible.filter((o) => selected.includes(o.id));
  const amount = (o) => {
    const text = String(draft[o.id] ?? o.cod_amount);
    if (!/^\d+(\.\d{1,2})?$/.test(text) || !Number.isSafeInteger(Math.round(Number(text) * 100)))
      throw Error("Enter a valid COD for " + o.number);
    return Math.round(Number(text) * 100);
  };
  const print = (rows) => run(() => printInvoices(rows, invoice, amount, call));
  const send = (rows) => run(async () => {
    const requests = rows.map((o) => {
      if (!o.eligible) throw Error(o.number + " is unavailable for booking.");
      const { invoice: invoice2, recipient_name, recipient_phone, recipient_address } = o;
      const cod = amount(o);
      return {
        id: o.id,
        cod,
        review: {
          invoice: invoice2,
          recipient_name,
          recipient_phone,
          recipient_address,
          cod_amount: cod / 100,
          note: ""
        }
      };
    });
    for (const { review: p } of requests) {
      if (!confirm(
        [
          "Review live parcel " + p.invoice,
          p.recipient_name,
          p.recipient_phone,
          p.recipient_address,
          "Collect \u09F3" + p.cod_amount,
          "Have you checked for prior bookings and verified any advance?"
        ].join("\n")
      ))
        return;
    }
    if (!confirm("Book " + rows.length + " real parcel(s) with Steadfast now?"))
      return;
    const results = [];
    for (const item of requests) {
      try {
        results.push(
          item.review.invoice + " \xB7 Consignment " + (await call("send", item)).cid
        );
      } catch (e) {
        results.push(item.review.invoice + " \xB7 " + e.message);
        break;
      }
    }
    select([]);
    await load();
    return results.join("\n");
  });
  return /* @__PURE__ */ jsxs("div", { className: "sf-panel", children: [
    /* @__PURE__ */ jsx("style", { children: style }),
    /* @__PURE__ */ jsxs("fieldset", { disabled: busy, children: [
      /* @__PURE__ */ jsxs("div", { className: "sf-actions", children: [
        /* @__PURE__ */ jsx("h2", { children: "Steadfast Courier" }),
        /* @__PURE__ */ jsx("button", { onClick: () => run(load), children: "Refresh" }),
        enabled && /* @__PURE__ */ jsx(
          "button",
          {
            onClick: () => run(async () => "Balance \u09F3" + (await call("balance")).balance),
            children: "Check balance"
          }
        )
      ] }),
      /* @__PURE__ */ jsx("div", { role: "status", children: busy ? "Working\u2026" : notice }),
      /* @__PURE__ */ jsx(
        Settings,
        {
          config,
          reload: load,
          run
        },
        config.revision
      ),
      /* @__PURE__ */ jsx("p", { children: enabled ? "Default COD \xB7 " + ruleNames[invoice.rule] + ". Saved amounts take priority. Verify advances and prior bookings before dispatch. Sending books real parcels." : "Steadfast is disabled. Existing shipments remain visible." }),
      /* @__PURE__ */ jsx("div", { className: "sf-actions", children: Object.entries({
        all: "All orders",
        ready: "Ready",
        sent: "Booked",
        locked: "Needs review",
        other: "Other"
      }).map(([v, label]) => /* @__PURE__ */ jsxs(
        "button",
        {
          "aria-pressed": !focus && status === v,
          onClick: () => {
            selectOrder(null);
            show(v);
            search("");
          },
          children: [
            label,
            " \xB7",
            " ",
            v === "all" ? orders.length : orders.filter((o) => classify(o) === v).length
          ]
        },
        v
      )) }),
      /* @__PURE__ */ jsxs("div", { className: "sf-actions", children: [
        /* @__PURE__ */ jsx(
          "input",
          {
            type: "search",
            "aria-label": "Find order",
            placeholder: "Order, phone, status or name",
            value: filter,
            onChange: (e) => {
              selectOrder(null);
              search(e.target.value);
            }
          }
        ),
        /* @__PURE__ */ jsx("button", { disabled: !marked.length, onClick: () => print(marked), children: "Print selected" }),
        enabled && /* @__PURE__ */ jsxs(
          "button",
          {
            className: "sf-primary",
            disabled: !marked.length,
            onClick: () => send(marked),
            children: [
              "Review selected (",
              marked.length,
              ")"
            ]
          }
        )
      ] }),
      !visible.length && /* @__PURE__ */ jsx("p", { children: "No matching orders." }),
      visible.map((o) => {
        const { id: id2 } = o;
        return /* @__PURE__ */ jsxs("article", { className: "sf-box", children: [
          /* @__PURE__ */ jsxs("div", { children: [
            /* @__PURE__ */ jsxs("label", { children: [
              /* @__PURE__ */ jsx(
                "input",
                {
                  type: "checkbox",
                  checked: selected.includes(id2),
                  onChange: (e) => select(
                    e.target.checked ? [...selected, id2] : selected.filter((k) => k !== id2)
                  )
                }
              ),
              " ",
              /* @__PURE__ */ jsx("strong", { children: o.number }),
              " \xB7 ",
              o.status
            ] }),
            /* @__PURE__ */ jsxs("p", { children: [
              o.date?.slice(0, 10),
              " \xB7 Total ",
              money(o.total),
              " \xB7 Shipping",
              " ",
              money(o.shipping ?? 0)
            ] }),
            /* @__PURE__ */ jsx("b", { children: o.recipient_name }),
            " \xB7 ",
            o.recipient_phone,
            /* @__PURE__ */ jsx("p", { children: o.recipient_address }),
            /* @__PURE__ */ jsxs("details", { children: [
              /* @__PURE__ */ jsx("summary", { children: "Customer order history" }),
              orders.filter(
                (p) => o.recipient_phone && p.recipient_phone === o.recipient_phone
              ).map((p) => /* @__PURE__ */ jsxs("p", { children: [
                p.number,
                " \xB7 ",
                p.status,
                " \xB7 ",
                p.delivery || p.state
              ] }, p.id))
            ] })
          ] }),
          /* @__PURE__ */ jsxs("div", { children: [
            /* @__PURE__ */ jsxs("div", { className: "sf-actions", children: [
              /* @__PURE__ */ jsxs("label", { children: [
                "COD \u09F3",
                " ",
                /* @__PURE__ */ jsx(
                  "input",
                  {
                    type: "number",
                    min: "0",
                    step: "0.01",
                    disabled: !o.eligible,
                    value: o.eligible ? draft[id2] ?? o.cod_amount : o.cod_amount,
                    onChange: (e) => edit({ ...draft, [id2]: e.target.value })
                  }
                )
              ] }),
              o.eligible && /* @__PURE__ */ jsxs(Fragment, { children: [
                /* @__PURE__ */ jsx(
                  "button",
                  {
                    onClick: () => run(async () => {
                      await call("save", { id: id2, cod: amount(o) });
                      await load();
                      return o.number + " COD saved.";
                    }),
                    children: "Save"
                  }
                ),
                /* @__PURE__ */ jsx("button", { className: "sf-primary", onClick: () => send([o]), children: "Send to Steadfast" })
              ] }),
              enabled && o.cid && /* @__PURE__ */ jsx(
                "button",
                {
                  onClick: () => run(async () => {
                    await call("status", { id: id2 });
                    await load();
                  }),
                  children: "Refresh status"
                }
              )
            ] }),
            /* @__PURE__ */ jsx("p", { children: o.cid ? "Consignment " + o.cid + " \xB7 " + (o.delivery || "Sent") + " " + (o.tracking || "") : o.state === "sending" ? "Booking locked. Reconcile invoice " + o.invoice : o.eligible ? "Ready for review" : "Booking unavailable" }),
            /* @__PURE__ */ jsxs("div", { className: "sf-actions", children: [
              /* @__PURE__ */ jsx("button", { onClick: () => print([o]), children: "Print invoice" }),
              enabled && !o.test && /* @__PURE__ */ jsx(
                "button",
                {
                  title: "Shares the billing phone with Steadfast",
                  onClick: () => run(async () => {
                    const r = await call("score", { id: id2 });
                    await load();
                    return o.number + " \xB7 Delivery " + r.score + " \xB7 Parcels " + (r.volume ?? "\u2014") + " \xB7 Delivered " + (r.delivered ?? "\u2014");
                  }),
                  children: "Check score"
                }
              ),
              o.score && /* @__PURE__ */ jsxs("strong", { children: [
                o.score,
                " delivered"
              ] })
            ] })
          ] })
        ] }, id2);
      })
    ] })
  ] });
}
const pages = { "/parcels": Parcels };
const widgets = {};
export {
  pages,
  widgets
};
