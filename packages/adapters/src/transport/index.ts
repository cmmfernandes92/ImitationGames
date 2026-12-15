import { readFile, stat } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { extname, join, normalize, resolve, sep } from "node:path";
import type { EpisodeId, Viewer } from "@ig/core/domain";
import type { EpisodeFeed, FeedMessage } from "@ig/core/ports";
import { WebSocketServer, type WebSocket } from "ws";
import type { HostChannel } from "../host-channel.ts";
import { VoiceRefusedError, type Voices } from "../elevenlabs-voices.ts";

export interface TransportOptions {
  readonly feed: EpisodeFeed;
  /** Starts a scripted episode. Rejects with `EpisodeBusyError` if one is already running. */
  readonly startEpisode: (seed: string | undefined) => Promise<{ episodeId: EpisodeId }>;
  /** The built client; served at `/`. */
  readonly staticDir: string;
  /** The client's asset store (ADR 31); served at `/baked/`. Absent: places make their assets at load. */
  readonly bakedDir?: string;
  readonly port: number;
  readonly host?: string;
  /** The host channel of a social episode (ADR 28): the viewer `host` gets it, one at a time. Absent: no host can connect. */
  readonly hostChannel?: HostChannel;
  /** Voices for the screen (a test): `POST /api/voices` makes a line's clip, `GET /voices/<hash>.mp3` serves it. Absent: the screen shows text. */
  readonly voices?: Voices;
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
  ".mp3": "audio/mpeg",
  ".woff2": "font/woff2",
  ".png": "image/png",
};

/**
 * HTTP and WebSocket transport (ADR 19). `/ws?viewer=spectator` or `/ws?viewer=seat:<id>`
 * streams the live episode through that viewer's projection. `/ws?viewer=host` streams what the
 * spectator sees and carries the host channel (ADR 28), for one host at a time.
 */
export async function startTransport(options: TransportOptions): Promise<Transport> {
  const root = resolve(options.staticDir);
  const sockets = new WebSocketServer({ noServer: true });
  /** The host socket currently holding the host channel, so a new host page can take over cleanly. */
  let activeHostSocket: WebSocket | undefined;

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
    if (url.pathname === "/api/voices") {
      const voices = options.voices;
      if (!voices) return json(res, 404, { error: "voices are off for this run" });
      if (req.method === "GET") return json(res, 200, { model: voices.model });
      if (req.method !== "POST") return json(res, 405, { error: "method not allowed" });
      const body = await readJson(req);
      const chunks = Array.isArray(body?.chunks) ? body.chunks.filter((c): c is string => typeof c === "string") : [];
      const voice = typeof body?.voice === "string" ? body.voice : "";
      const episodeId = typeof body?.episodeId === "string" ? body.episodeId : undefined;
      try {
        json(res, 200, await voices.make({ voice, chunks, ...(episodeId ? { episodeId } : {}) }));
      } catch (err) {
        if (err instanceof VoiceRefusedError) json(res, 422, { error: err.message });
        else json(res, 502, { error: err instanceof Error ? err.message : String(err) });
      }
      return;
    }
    if (req.method === "GET" && url.pathname.startsWith("/voices/")) {
      const file = options.voices?.file(url.pathname.slice("/voices/".length));
      if (!file) return json(res, 404, { error: "not found" });
      try {
        const bytes = await readFile(file);
        res.writeHead(200, { "content-type": "audio/mpeg", "cache-control": "max-age=31536000, immutable" });
        res.end(bytes);
      } catch {
        json(res, 404, { error: "not found" });
      }
      return;
    }
    if (req.method === "GET" && url.pathname.startsWith("/baked/")) {
      if (!options.bakedDir) return json(res, 404, { error: "no asset store" });
      return serveStatic(resolve(options.bakedDir), url.pathname.slice("/baked".length), res);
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
    const channel = options.hostChannel;
    if (viewer.kind === "host" && !channel) {
      const message = "this run has no host";
      ws.send(JSON.stringify({ type: "error", message } satisfies FeedMessage));
      ws.close(1008, message);
      return;
    }
    if (viewer.kind === "host" && channel && activeHostSocket && activeHostSocket !== ws) {
      const previous = activeHostSocket;
      activeHostSocket = undefined;
      channel.detach();
      const message = "another host page took over";
      if (previous.readyState === previous.OPEN) {
        previous.send(JSON.stringify({ type: "error", message } satisfies FeedMessage));
      }
      previous.close(1008, message);
    }
    const forward = (message: FeedMessage) => {
      if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(message));
    };
    const unsubscribe = options.feed.subscribe(viewer, forward);
    ws.on("close", unsubscribe);
    if (viewer.kind !== "host" || !channel) return;
    activeHostSocket = ws;
    channel.attach(forward);
    ws.on("message", (data) => {
      if (activeHostSocket !== ws) return;
      let message: unknown;
      try {
        message = JSON.parse(String(data));
      } catch {
        return forward({ type: "host_error", message: "not JSON" });
      }
      channel.receive(message);
    });
    ws.on("close", () => {
      if (activeHostSocket === ws) {
        activeHostSocket = undefined;
        channel.detach();
      }
    });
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
  if (param === "host") return { kind: "host" };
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
