import { defineConfig } from "vite";

// Built into dist/ and served by the Game Server. During `vite dev`, API and WebSocket calls go to it.
export default defineConfig({
  build: { outDir: "dist", emptyOutDir: true },
  server: {
    proxy: {
      "/api": "http://localhost:8787",
      "/ws": { target: "ws://localhost:8787", ws: true },
    },
  },
});
