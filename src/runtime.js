import { definePlugin } from "emdash";
import { env } from "cloudflare:workers";
import { id, version, adminPages, steadfast } from "./plugin.js";
import { admin } from "./service.js";
import { bindings, getConfig, saveConfig, publicConfig } from "./config.js";
import { handleWebhook } from "./webhook.js";

import { parsedRequest } from "./request.js";
export function createPlugin(options = {}) {
  const { capabilities, allowedHosts, options: config } = steadfast(options);
  const load = () => getConfig(env.DB, config.settingsKey);
  return definePlugin({
    id,
    version,
    capabilities,
    allowedHosts,
    hooks: {},
    admin: { pages: adminPages },
    routes: {
      parcels: {
        methods: ["POST"],
        handler: (ctx) =>
          admin(
            parsedRequest(ctx),
            bindings(env, config),
            () => ctx.user?.role === 50,
            async () => (await load()).settings,
          ),
      },
      settings: {
        methods: ["POST"],
        handler: async (ctx) => {
          const req = parsedRequest(ctx);
          if (
            ctx.user?.role !== 50 ||
            req.headers.get("Origin") !== new URL(req.url).origin ||
            req.headers.get("Content-Type") !== "application/json"
          )
            return Response.json(
              { error: "Administrator required" },
              { status: 403 },
            );
          const body = ctx.input ?? {};
          if (body.action === "save")
            return saveConfig(env.DB, config.settingsKey, body);
          return Response.json(
            {
              ...publicConfig(await load()),
              configured: !!(env.SF_KEY && env.SF_SECRET),
              webhook: !!env.SF_TOKEN,
            },
            { headers: { "Cache-Control": "private, no-store" } },
          );
        },
      },
      webhook: {
        methods: ["POST"],
        public: true,
        handler: (ctx) => handleWebhook(parsedRequest(ctx), env, config),
      },
    },
  });
}
