import { readFile, stat } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, join, normalize, resolve, sep } from "node:path";
import type { EpisodeId, Viewer } from "@ig/core/domain";
import type { EpisodeFeed, FeedMessage } from "@ig/core/ports";
import { WebSocketServer, type WebSocket } from "ws";

export interface TransportOptions {
  readonly feed: EpisodeFeed;
  /** Starts a scripted episode. Rejects with `EpisodeBusyError` if one is already running. */
  readonly startEpisode: (seed: string | undefined) => Promise<{ episodeId: EpisodeId }>;
  /** The built client; served at `/`. */
  readonly staticDir: string;
  readonly port: number;
  readonly host?: string;
}

export class EpisodeBusyError extends Error {
  constructor() {
    super("an episode is already running");
  }
}

export interface Transport {
  readonly port: number;
  close(): Promise<void>;
}

const CONTENT_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".ico": "image/x-icon",
  ".flac": "audio/flac",
};

/**
 * HTTP and WebSocket transport (ADR 19). `/ws?viewer=spectator` or `/ws?viewer=seat:<id>`
 * streams the live episode through that viewer's projection. The host channel comes later.
 */
export async function startTransport(options: TransportOptions): Promise<Transport> {
  const root = resolve(options.staticDir);
  const sockets = new WebSocketServer({ noServer: true });

  const server = createServer((req, res) => {
    handleHttp(req, res).catch((err: unknown) => {
      if (!res.headersSent) json(res, 500, { error: err instanceof Error ? err.message : String(err) });
    });
  });

  async function handleHttp(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (req.method === "POST" && url.pathname === "/api/episodes") {
      const body = await readJson(req);
      const seed = typeof body?.seed === "string" && body.seed.trim() ? body.seed.trim() : undefined;
      try {
        json(res, 202, await options.startEpisode(seed));
      } catch (err) {
        if (err instanceof EpisodeBusyError) json(res, 409, { error: err.message });
        else throw err;
      }
      return;
    }
    if (req.method === "GET") return serveStatic(root, url.pathname, res);
    json(res, 405, { error: "method not allowed" });
  }

  server.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname !== "/ws") {
      socket.destroy();
      return;
    }
    sockets.handleUpgrade(req, socket, head, (ws) => connect(ws, url.searchParams.get("viewer")));
  });

  function connect(ws: WebSocket, viewerParam: string | null): void {
    const viewer = parseViewer(viewerParam);
    if (!viewer) {
      ws.send(JSON.stringify({ type: "error", message: `unknown viewer ${viewerParam}` } satisfies FeedMessage));
      ws.close(1008, "unknown viewer");
      return;
    }
    const unsubscribe = options.feed.subscribe(viewer, (message) => {
      if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(message));
    });
    ws.on("close", unsubscribe);
  }

  await new Promise<void>((done) => server.listen(options.port, options.host ?? "127.0.0.1", done));
  const port = (server.address() as AddressInfo).port;

  return {
    port,
    close: () =>
      new Promise<void>((done) => {
        for (const client of sockets.clients) client.terminate();
        sockets.close();
        server.close(() => done());
      }),
  };
}

export function parseViewer(param: string | null): Viewer | undefined {
  if (param === null || param === "spectator") return { kind: "spectator" };
  const match = /^seat:([\w-]+)$/.exec(param);
  return match ? { kind: "seat", seat: match[1] as string } : undefined;
}

async function serveStatic(root: string, pathname: string, res: ServerResponse): Promise<void> {
  const relative = normalize(decodeURIComponent(pathname === "/" ? "/index.html" : pathname));
  const file = join(root, relative);
  if (!file.startsWith(root + sep)) return json(res, 403, { error: "forbidden" });
  try {
    if (!(await stat(file)).isFile()) throw new Error("not a file");
  } catch {
    if (pathname === "/") {
      res.writeHead(503, { "content-type": "text/plain; charset=utf-8" });
      res.end("The client isn't built. Run `npm run build:client`, or start with `npm run server`.");
      return;
    }
    return json(res, 404, { error: "not found" });
  }
  res.writeHead(200, { "content-type": CONTENT_TYPES[extname(file)] ?? "application/octet-stream" });
  res.end(await readFile(file));
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown> | undefined> {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 10_000) throw new Error("request body too large");
  }
  if (!raw.trim()) return undefined;
  const parsed: unknown = JSON.parse(raw);
  return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : undefined;
}

function json(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "content-type": "application/json" });
  res.end(JSON.stringify(body));
}
