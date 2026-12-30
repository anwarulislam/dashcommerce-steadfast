// Reuse a pre-existing parcel table without copying shipments. Only identifiers
// supplied by the site operator at build time can be substituted.
export function bindings(env, { table = "steadfast_parcels" } = {}) {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(table))
    throw Error("Invalid parcel table name");
  const DB = {
    prepare(sql) {
      return env.DB.prepare(sql.replaceAll("steadfast_parcels", table));
    },
  };
  return {
    DB,
    SF_KEY: env.SF_KEY,
    SF_SECRET: env.SF_SECRET,
    SF_TOKEN: env.SF_TOKEN,
  };
}
const initial = {
  courier: true,
  updates: true,
  codRule: "full",
  invoiceTitle: "",
  invoiceNote: "",
  invoiceLogo: true,
};
export async function getConfig(db, key) {
  const row = await db
    .prepare("SELECT value,revision FROM options WHERE name=?")
    .bind(key)
    .first();
  return {
    settings: { ...initial, ...JSON.parse(row?.value ?? "{}") },
    revision: row ? String(row.revision) : null,
  };
}
export function publicConfig(config) {
  const { settings, revision } = config;
  return {
    revision,
    values: Object.fromEntries(
      Object.keys(initial).map((k) => [k, settings[k]]),
    ),
  };
}
export async function saveConfig(db, key, body) {
  const { values, revision } = body;
  const invalid = (message) =>
    Response.json({ error: message }, { status: 422 });
  if (!values || !["full", "shipping", "zero"].includes(values.codRule))
    return invalid("Invalid COD rule");
  for (const k of Object.keys(initial)) {
    if (typeof values[k] !== typeof initial[k]) return invalid("Check " + k);
  }
  if (values.invoiceTitle.length > 500 || values.invoiceNote.length > 3000)
    return invalid("Invoice text too long");
  const current = await getConfig(db, key);
  const conflict = () =>
    Response.json(
      { error: "Settings changed. Reload to continue." },
      { status: 409 },
    );
  if (current.revision !== revision) return conflict();
  for (const k of Object.keys(initial)) current.settings[k] = values[k];
  const value = JSON.stringify(current.settings);
  const res = await (
    revision === null
      ? db
          .prepare(
            "INSERT OR IGNORE INTO options(name,value,revision) VALUES(?,?,1)",
          )
          .bind(key, value)
      : db
          .prepare(
            "UPDATE options SET value=?,revision=revision+1 WHERE name=? AND revision=?",
          )
          .bind(value, key, revision)
  ).run();
  if (!res.meta.changes) return conflict();
  return Response.json({ revision: String(Number(revision) + 1) });
}
