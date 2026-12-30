# Steadfast Courier for DashCommerce

An independent native [EmDash](https://github.com/emdash-cms/emdash) plugin for [DashCommerce](https://github.com/emdashCommerce/dashcommerce) stores in Bangladesh. It adds a **Steadfast Courier** page in EmDash for manual fulfillment. No changes to the checkout or shipping-rate provider are required.

- Review single or multiple BDT orders before dispatch. Each shipment requires confirmation.
- Save a COD override, including zero. Choose full order value, total less shipping, or zero as the default.
- Print individual or batch invoices and see order history by normalized billing phone.
- Check balance, retrieve a phone's delivery score, refresh status and accept courier updates.
- Block preview orders, concurrent submissions and retries after ambiguous booking failures.

## Choose an installation path

| Package | Purpose |
| --- | --- |
| [Native npm package](https://www.npmjs.com/package/@anwarulislam/dashcommerce-steadfast) | Adds courier operations to the deployed storefront. |
| [EmDash registry companion](https://plugins.emdashcms.com/plugins/@anwaar.bsky.social/dashcommerce-steadfast) | Adds a setup guide in EmDash. It requests no permissions and does not book shipments. |

The [companion source](./registry-setup) is maintained here and published separately. Installing the guide is optional.

## Compatibility

Designed for native DashCommerce 0.12.x, EmDash 1.8.x, React 19 and Astro on Cloudflare Workers with D1 bound as `DB`. The plugin uses native code, Worker secrets and the current DashCommerce order storage schema. It is not a sandboxed marketplace package. Retest integrations when upgrading DashCommerce or EmDash.

## Installation

From the storefront project, install the native plugin using npm.

```sh
npm install @anwarulislam/dashcommerce-steadfast@0.1.0
```

Alternatively, install the same version from the GitHub tag using Bun. Choose one source. The compiled React entry is included.

```sh
bun add https://github.com/anwarulislam/dashcommerce-steadfast/archive/refs/tags/v0.1.0.tar.gz
```

Run the additive migration once against the same D1 database as the storefront. Use `--local` for local testing. Substitute the actual database name and check the selected account before applying remotely.

```sh
npx wrangler d1 execute YOUR_DATABASE --remote --file=node_modules/@anwarulislam/dashcommerce-steadfast/migrations/001-parcels.sql
```

Register the plugin next to DashCommerce inside the existing EmDash integration in `astro.config.mjs`. Keep the site's other plugins and configuration.

```js
import { dashcommerce } from "@dashcommerce/core"
import { steadfast } from "@anwarulislam/dashcommerce-steadfast/plugin"

// In emdash({ ... })
const plugins = [dashcommerce(), steadfast()]
```

Use secret prompts for the Worker that serves the store. Never commit real values or put them in the browser bundle.

```sh
npx wrangler secret put SF_KEY
npx wrangler secret put SF_SECRET
npx wrangler secret put SF_TOKEN
```

`SF_KEY` and `SF_SECRET` are the Steadfast API credentials. `SF_TOKEN` is the shared webhook bearer token. Without it, incoming updates are rejected. Rebuild and deploy the host, then open **EmDash → Steadfast Courier** at `/_emdash/admin/plugins/dashcommerce-steadfast/parcels`. An optional `?order=<encoded id>` opens one order. Use **Check balance** for a read-only connection check.

## Operation

The dashboard requires the administrator role. Settings are stored in the host's D1 options table with revision checks. Only the six courier fields are writable. Credential values stay server-side. Invoice contact and logo data may be supplied by the host through the same settings object.

- The plugin reads DashCommerce orders and items. It sends the invoice, billing name, billing phone, billing address, COD amount and an empty note to Steadfast. Phone score checks send the phone number to Steadfast. No payment references or customer notes are sent.
- Check all advances manually. The shipping deduction option assumes that shipping was paid. It does not verify payments. Never book an imported order without checking prior dispatches.
- Only pending, processing and on-hold BDT orders with a usable recipient can be booked. Orders marked `metadata.preview` or numbered `TEST-…` are blocked. Other eligible orders can create real shipments even on a staging host.
- Bulk booking is sequential and stops at the first failure. Accepted consignments remain locked. An uncertain response leaves the order in **Needs review**. Look up the saved invoice in the courier portal. An operator must reconcile the consignment in D1 before clearing a lock. Never retry a possibly accepted booking.
- The courier status is separate from order and payment status. No automatic fulfillment, refunds, captures, cancellation or email is performed. The first release loads the order list as one admin request and targets small stores.

## Webhook

Configure a JSON POST to `/_emdash/api/plugins/dashcommerce-steadfast/webhook` with `Authorization: Bearer <SF_TOKEN>`. Include `status` and either `consignment_id` or `tracking_code`. Test delivery from the provider before depending on updates. If the host reserves the Authorization header, mount the exported handler on a dedicated path before the host's login check.

```js
import { handleWebhook } from "@anwarulislam/dashcommerce-steadfast/webhook"

if (new URL(request.url).pathname === "/api/steadfast/webhook") {
  return handleWebhook(request, env)
}
```

For an existing compatible deployment, pass `{ table, settingsKey }` to `steadfast()` and the same options as the third argument of `handleWebhook()`. Verify the existing table against the migration before using it. Keep that table in backups with the orders. Starting with an empty table for previously booked orders risks duplicate shipments.

## Development

Use Node 24. Unit tests run against SQLite with synthetic orders and mocked courier responses. No account or live booking is required.

```sh
npm ci --legacy-peer-deps
npm test
npm run build
npm pack --dry-run
```

The host supplies the peer dependencies. Edit `src/admin/entry.jsx`, then rebuild and commit the generated `src/admin/entry.js`. The GitHub workflow runs tests, checks generated output and inspects the package. It has no deployment credentials.

MIT licensed. Independent project, unaffiliated with Steadfast, EmDash or DashCommerce.
