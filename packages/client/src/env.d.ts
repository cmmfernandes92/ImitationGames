/// <reference types="vite/client" />

/** Every bake recipe's freshness hash, computed by the build (build/bake-plugin.ts; ADR 31). */
declare module "virtual:bake-hashes" {
  export const HASHES: Readonly<Record<string, string>>;
}
