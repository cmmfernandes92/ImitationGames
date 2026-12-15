import { HASHES } from "virtual:bake-hashes";
import type { StoreOptions } from "./store.ts";

/**
 * The asset store's options for a page: the build's hashes, and what the page's address asks.
 *   ?baked=0       no store: every recipe runs
 *   ?baked=check   the store is used, and `__assets.check()` compares it with the recipes
 * In development every result the store lacks is handed to the dev server to keep.
 */
export function storeOptions(params: URLSearchParams): StoreOptions {
  const asked = params.get("baked");
  return { hashes: HASHES, mode: asked === "0" ? "off" : asked === "check" ? "check" : "use", record: import.meta.env.DEV };
}
