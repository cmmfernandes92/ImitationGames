// A tiny local server for the stream overlay. The orb page subscribes to /events (Server-Sent
// Events), turns to face where the model is about to act, and plays the model's spoken lines from
// /audio/. Nothing private (notes, the Dark's words, thinking) is ever sent here.

import { createServer, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

export type OverlayEvent =
  | { type: "state"; state: "starting" | "looking" | "deciding" | "acting" | "paused" | "stopped" }
  | { type: "look"; x: number; y: number } // fractions of the game window, 0..1 from the top-left
  | { type: "rest" }
  | { type: "say"; url: string; text: string; seconds: number; captions: { text: string; start: number }[] }; // a spoken line: the page plays it and shows its captions

const ORB_DIR = fileURLToPath(new URL("../orb/dist/", import.meta.url));
const TYPES: Record<string, string> = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg", ".hdr": "application/octet-stream" };

export type Overlay = { send: (e: OverlayEvent) => void; listeners: () => number; close: () => void };

/** Serves the orb page, the event feed, and the spoken clips in `audioDir` at /audio/<name>.mp3. */
export function startOverlayServer(port: number, audioDir: string): Overlay {
  const clients = new Set<ServerResponse>();
  let last: OverlayEvent = { type: "state", state: "starting" };

  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", `http://127.0.0.1:${port}`);
    if (url.pathname === "/events") {
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-cache", connection: "keep-alive", "access-control-allow-origin": "*" });
      res.write(`data: ${JSON.stringify(last)}\n\n`);
      clients.add(res);
      req.on("close", () => clients.delete(res));
      return;
    }
    const clip = /^\/audio\/([\w.-]+\.mp3)$/.exec(url.pathname);
    if (clip) {
      try {
        const body = await readFile(join(audioDir, clip[1]!));
        res.writeHead(200, { "content-type": "audio/mpeg", "access-control-allow-origin": "*", "cache-control": "no-cache" });
        res.end(body);
      } catch {
        res.writeHead(404).end("not found");
      }
      return;
    }
    // Everything else is the built orb page, if there is one.
    const path = normalize(url.pathname === "/" ? "/index.html" : url.pathname);
    try {
      const body = await readFile(join(ORB_DIR, path));
      res.writeHead(200, { "content-type": TYPES[extname(path)] ?? "application/octet-stream" });
      res.end(body);
    } catch {
      res.writeHead(404).end("not found");
    }
  });
  server.listen(port, "127.0.0.1");

  return {
    send(e) {
      if (e.type === "state") last = e;
      const line = `data: ${JSON.stringify(e)}\n\n`;
      for (const c of clients) c.write(line);
    },
    listeners: () => clients.size,
    close() {
      for (const c of clients) c.end();
      server.close();
    },
  };
}
