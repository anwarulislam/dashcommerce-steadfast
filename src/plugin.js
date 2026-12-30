export const id = "dashcommerce-steadfast";
export const version = "0.1.0";
export const adminPages = [
  { path: "/parcels", label: "Steadfast Courier", icon: "truck" },
];

export function steadfast({
  table = "steadfast_parcels",
  settingsKey = "dashcommerce-steadfast:settings",
} = {}) {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(table))
    throw Error("Invalid parcel table name");
  if (typeof settingsKey !== "string" || !settingsKey)
    throw Error("Invalid settings key");
  return {
    id,
    version,
    format: "native",
    entrypoint: "@anwarulislam/dashcommerce-steadfast/runtime",
    capabilities: ["network:request"],
    allowedHosts: ["portal.packzy.com"],
    adminEntry: "@anwarulislam/dashcommerce-steadfast/admin",
    adminPages,
    options: { table, settingsKey },
  };
}
export default steadfast;
