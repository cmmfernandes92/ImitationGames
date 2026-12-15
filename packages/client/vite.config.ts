import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { bakePlugin } from "./build/bake-plugin.ts";

const page = (name: string) => fileURLToPath(new URL(name, import.meta.url));

// Built into dist/ and served by the Game Server. During `vite dev`, API and WebSocket calls go to it.
// index.html is the client; events.html is the plain event list, kept for debugging;
// look.html shows one place of a module on its own, for look development.
export default defineConfig({
  plugins: [bakePlugin()],
  build: { outDir: "dist", emptyOutDir: true, rollupOptions: { input: { index: page("index.html"), events: page("events.html"), look: page("look.html"), hall: page("hall.html") } } },
  server: {
    proxy: {
      "/api": "http://localhost:8787",
      "/ws": { target: "ws://localhost:8787", ws: true },
    },
  },
});
