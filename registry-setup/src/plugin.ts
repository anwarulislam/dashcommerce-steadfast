import { guide } from "./guide.js";
export default {
  routes: {
    admin: {
      handler: async ({ input }: { input: unknown }) =>
        input && typeof input === "object" ? guide() : { blocks: [] },
    },
  },
};
