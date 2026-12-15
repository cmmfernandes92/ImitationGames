import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import type { IncomingMessage } from "node:http";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { Plugin } from "vite";
import { encodePng } from "./png.ts";
import { recipeHashes } from "./recipe-hashes.ts";

/**
 * The asset store's side of the build (ADR 31):
 *   `virtual:bake-hashes`   every recipe's freshness hash, computed when the module is loaded (dev and build)
 *   GET  /baked/<path>      the store's files, in development (the Game Server serves them otherwise)
 *   POST /__bake/file       development: a result's pixels (PNG) or raw typed arrays (.bin)
 *   POST /__bake/entry      development: a result's header, added to its module's manifest
 */

const PACKAGE = fileURLToPath(new URL("..", import.meta.url));
/** Where the store lives: generated, kept out of git. */
export const STORE_DIR = join(PACKAGE, ".baked");
const VIRTUAL = "virtual:bake-hashes";
const RESOLVED = `\0${VIRTUAL}`;
const TYPES: Record<string, string> = { ".json": "application/json", ".png": "image/png", ".bin": "application/octet-stream" };

const body = (req: IncomingMessage): Promise<Buffer> =>
  new Promise((done, fail) => {
    const parts: Buffer[] = [];
    req.on("data", (p: Buffer) => parts.push(p));
    req.on("end", () => done(Buffer.concat(parts)));
    req.on("error", fail);
  });

export function bakePlugin(): Plugin {
  // manifest writes one at a time, so two results never overwrite each other's entry
  let writing = Promise.resolve();
  const inStore = (path: string): string | null => {
    const file = normalize(join(STORE_DIR, path));
    return file.startsWith(STORE_DIR + sep) ? file : null;
  };
  return {
    name: "ig-bake",
    resolveId: (id) => (id === VIRTUAL ? RESOLVED : null),
    load: (id) => (id === RESOLVED ? `export const HASHES = ${JSON.stringify(recipeHashes(PACKAGE))};` : null),
    configureServer(server) {
      // any source file may be in a recipe's closure: the hashes are worked out again on the next load
      server.watcher.on("change", () => {
        const module = server.moduleGraph.getModuleById(RESOLVED);
        if (module) server.moduleGraph.invalidateModule(module);
      });
      server.middlewares.use((req, res, next) => {
        const url = new URL(req.url ?? "/", "http://localhost");
        const handle = async () => {
          if (req.method === "GET" && url.pathname.startsWith("/baked/")) {
            const file = inStore(decodeURIComponent(url.pathname.slice("/baked/".length)));
            if (!file || !existsSync(file)) return void res.writeHead(404).end();
            res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream", "cache-control": "no-store" });
            return void res.end(await readFile(file));
          }
          if (req.method === "POST" && url.pathname === "/__bake/file") {
            const name = url.searchParams.get("name") ?? "";
            if (/^[\w.-]+\.bin$/.test(name)) {
              const raw = await body(req);
              mkdirSync(join(STORE_DIR, "files"), { recursive: true });
              writeFileSync(join(STORE_DIR, "files", name), raw);
              return void res.writeHead(204).end();
            }
            const width = Number(url.searchParams.get("width"));
            const height = Number(url.searchParams.get("height"));
            if (!/^[\w.-]+\.png$/.test(name) || !(width > 0 && height > 0)) return void res.writeHead(400).end();
            const png = encodePng(width, height, new Uint8Array(await body(req)));
            mkdirSync(join(STORE_DIR, "files"), { recursive: true });
            writeFileSync(join(STORE_DIR, "files", name), png);
            return void res.writeHead(204).end();
          }
          if (req.method === "POST" && url.pathname === "/__bake/entry") {
            const { module, key, header } = JSON.parse((await body(req)).toString("utf8")) as { module: string; key: string; header: unknown };
            if (!/^[\w-]+$/.test(module)) return void res.writeHead(400).end();
            writing = writing.then(() => {
              const file = join(STORE_DIR, "manifests", `${module}.json`);
              mkdirSync(join(STORE_DIR, "manifests"), { recursive: true });
              const manifest = existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as { format: number; entries: Record<string, unknown> }) : { format: 1, entries: {} };
              manifest.entries[key] = header;
              const entries = Object.fromEntries(Object.entries(manifest.entries).sort(([a], [b]) => a.localeCompare(b)));
              writeFileSync(file, `${JSON.stringify({ format: 1, entries }, null, 1)}\n`);
            });
            await writing;
            return void res.writeHead(204).end();
          }
          next();
        };
        handle().catch((error: unknown) => {
          res.writeHead(500).end(String(error));
        });
      });
    },
  };
}
