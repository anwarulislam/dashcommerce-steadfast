const name = "@anwarulislam/dashcommerce-steadfast";
const repo = "https://github.com/anwarulislam/dashcommerce-steadfast";
const section = (text) => ({ type: "section", text });
const header = (text) => ({ type: "header", text });
const code = (code, language = "bash") => ({ type: "code", language, code });
const link = (label, url, appearance = "secondary") => ({
  type: "link",
  label,
  target: { kind: "external", url },
  appearance,
});

export function guide() {
  return {
    blocks: [
      header("Steadfast Courier for DashCommerce"),
      {
        type: "banner",
        title: "Setup guide only",
        description:
          "This page has no access to orders, credentials or courier services. Install the native package in your storefront to book parcels.",
      },
      section(
        "Manage Bangladesh deliveries in EmDash. Review cash on delivery (COD), book individual or multiple parcels, print invoices, check delivery scores and refresh shipment status.",
      ),
      {
        type: "actions",
        elements: [
          link("Installation guide", repo + "#installation", "primary"),
          link("npm package", "https://www.npmjs.com/package/" + name),
          link("GitHub", repo),
        ],
      },
      {
        type: "fields",
        fields: [
          {
            label: "Host",
            value: "Cloudflare Workers with a D1 binding named DB",
          },
          {
            label: "Store",
            value: "Native DashCommerce 0.12.x · EmDash 1.8.x · React 19",
          },
          { label: "Currency", value: "Bangladeshi taka (BDT)" },
        ],
      },
      header("1. Install the native package"),
      section(
        "Run this in the existing storefront project. The integration requires native DashCommerce Core.",
      ),
      code("npm install " + name + "@0.1.0"),
      header("2. Prepare the shipment table"),
      section(
        "For a new installation, back up the store database and replace YOUR_DATABASE with its D1 name. If migrating existing shipments, reuse the compatible parcel table described in the installation guide to prevent duplicate bookings.",
      ),
      code(
        "npx wrangler d1 execute YOUR_DATABASE --remote --file=node_modules/" +
          name +
          "/migrations/001-parcels.sql",
      ),
      header("3. Register the plugin"),
      section(
        "In astro.config.mjs add the import and include steadfast() alongside your existing plugins in the EmDash configuration.",
      ),
      code(
        "import { steadfast } from '" +
          name +
          "/plugin'\n\n// Inside the existing emdash({ ... }) configuration\nplugins: [dashcommerce(), steadfast()]",
        "ts",
      ),
      header("4. Store credentials and deploy"),
      section(
        "Use the Worker secret prompts for your API key, secret key and shared webhook token. Keep them out of source control and support messages.",
      ),
      code(
        "npx wrangler secret put SF_KEY\nnpx wrangler secret put SF_SECRET\nnpx wrangler secret put SF_TOKEN",
      ),
      section(
        "Rebuild and deploy the storefront. Sign in as an administrator and open Steadfast Courier → Check balance. This checks the API connection without booking a shipment.",
      ),
      header("5. Configure delivery updates"),
      section(
        "For automatic status updates, configure Steadfast to POST JSON to the path below on your store domain. Use Bearer authentication with SF_TOKEN. See the webhook guide if your host reserves the Authorization header.",
      ),
      section("/_emdash/api/plugins/dashcommerce-steadfast/webhook"),
      {
        type: "banner",
        title: "Before booking",
        description:
          "Check previous shipments and verify any advance payment before setting COD. Sending an eligible order books a real parcel. Reconcile a timed-out booking in the courier portal before retrying.",
      },
      {
        type: "actions",
        elements: [
          link("Webhook guide", repo + "#webhook"),
          link("Releases", repo + "/releases"),
          link("Report an issue", repo + "/issues"),
        ],
      },
    ],
  };
}
