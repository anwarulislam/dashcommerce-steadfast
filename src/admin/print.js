export async function printInvoices(orders, invoice, amount, call) {
  const money = (n) => "৳" + (n / 100).toFixed(2);
  const pages = await Promise.all(
    orders.map(async (o) => ({
      o,
      cod: amount(o),
      items: (await call("items", { id: o.id })).items,
    })),
  );
  const frame = document.createElement("iframe");
  frame.title = "Printable invoices";
  frame.style.cssText = "position:fixed;left:-9999px;width:800px;height:900px";
  document.body.append(frame);
  const doc = frame.contentDocument;
  function add(parent, tag, text = "") {
    const el = doc.createElement(tag);
    el.textContent = text;
    parent.append(el);
    return el;
  }
  try {
    add(
      doc.head,
      "style",
      "body{font:16px/1.5 system-ui}section:not(:last-child){break-after:page}table{width:100%}td{padding:10px;border-bottom:1px solid #aaa}p{white-space:pre-wrap}",
    );
    for (const { o, cod, items } of pages) {
      const section = add(doc.body, "section");
      if (invoice.logo) {
        const img = add(section, "img");
        img.width = 140;
        img.src = invoice.logo.startsWith("file:")
          ? "/_emdash/api/media/file/" +
            invoice.logo.slice(5).split("/").map(encodeURIComponent).join("/")
          : "/images/wp/" + encodeURIComponent(invoice.logo) + ".webp";
        await img.decode().catch(() => {});
      }
      add(section, "h1", invoice.title || "Invoice");
      add(
        section,
        "p",
        [invoice.phone, invoice.address].filter(Boolean).join(" · "),
      );
      add(section, "h2", o.number + " · " + o.date.slice(0, 10));
      add(
        section,
        "p",
        o.recipient_name +
          " · " +
          o.recipient_phone +
          "\n" +
          o.recipient_address,
      );
      add(
        section,
        "h3",
        "Steadfast · " + (o.cid || "Unbooked") + " · COD " + money(cod),
      );
      const table = add(section, "table");
      for (const item of items) {
        const tr = add(table, "tr");
        for (const value of [
          item.name,
          "× " + item.quantity,
          money(item.amount),
        ])
          add(tr, "td", value);
      }
      add(
        section,
        "p",
        "Subtotal " + money(o.subtotal) + " · Shipping " + money(o.shipping),
      );
      add(section, "h2", "Total " + money(o.total));
      if (invoice.note) add(section, "p", invoice.note);
    }
    frame.contentWindow.onafterprint = () => frame.remove();
    frame.contentWindow.print();
  } finally {
    setTimeout(() => frame.remove(), 60000);
  }
}
