import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// The stream overlay page. Built into dist/, which the harness serves at http://127.0.0.1:7341/
// (src/stream.ts), so asset paths are relative. The orb itself is the client's: imported, not copied.
export default defineConfig({
  root: here("."),
  base: "./",
  resolve: {
    alias: { "@client": here("../../../packages/client/src") },
    dedupe: ["three"],
  },
  build: { outDir: "dist", emptyOutDir: true },
  server: {
    host: "127.0.0.1",
    port: 7342,
    strictPort: true,
    fs: { allow: [here("../../..")] },
    // while iterating beside a running harness, the page's /events is the harness's feed, and /audio its spoken lines
    proxy: { "/events": "http://127.0.0.1:7341", "/audio": "http://127.0.0.1:7341" },
  },
});
