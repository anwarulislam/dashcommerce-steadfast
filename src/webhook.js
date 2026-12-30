import { webhook } from "./service.js";
import { bindings, getConfig } from "./config.js";
import { steadfast } from "./plugin.js";

// Hosts behind HTTP Basic authentication can expose only this handler on an
// exception path. It independently requires the courier bearer token.
export function handleWebhook(req, env, options = {}) {
  const { table, settingsKey } = steadfast(options).options;
  return webhook(
    req,
    bindings(env, { table }),
    async () => (await getConfig(env.DB, settingsKey)).settings,
  );
}
