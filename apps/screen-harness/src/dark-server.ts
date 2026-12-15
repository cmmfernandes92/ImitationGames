// The Dark's remote console: a small page on the home network, so the Dark can speak, pause and
// stop from a phone or another computer without touching the game Mac's keyboard (which would take
// focus from the game). Opt-in (--remote). Every request needs the secret token from the link; the
// token is kept in dark-token.txt beside the harness so the link stays the same between runs.

import { randomBytes, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage } from "node:http";
import { readFile, writeFile } from "node:fs/promises";
import { networkInterfaces } from "node:os";

export type DarkStatus = {
  model: string;
  turn: number;
  spent: number;
  budget: number;
  state: string;
  lastMove: string;
  lastSaid: string;
  queued: number;
};

export type DarkHandlers = {
  status: () => DarkStatus;
  speak: (words: string) => void;
  command: (name: "pause" | "resume" | "stop" | "save") => void;
};

export async function loadToken(file: string): Promise<string> {
  const saved = (await readFile(file, "utf8").catch(() => "")).trim();
  if (saved.length >= 16) return saved;
  const token = randomBytes(12).toString("base64url");
  await writeFile(file, `${token}\n`, { mode: 0o600 });
  return token;
}

/** The Mac's addresses on the local network (Wi-Fi or Ethernet), for the link. */
export function lanAddresses(): string[] {
  return Object.values(networkInterfaces())
    .flat()
    .filter((a): a is NonNullable<typeof a> => !!a && a.family === "IPv4" && !a.internal)
    .map((a) => a.address);
}

function sameToken(given: string | null, token: string): boolean {
  if (!given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function body(req: IncomingMessage): Promise<string> {
  let text = "";
  for await (const chunk of req) {
    text += String(chunk);
    if (text.length > 4000) break;
  }
  return text;
}

export function startDarkServer(port: number, token: string, h: DarkHandlers): { close: () => void } {
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", "http://dark.local");
    const given = url.searchParams.get("t") ?? (req.headers["x-dark-token"] as string | undefined) ?? null;
    if (!sameToken(given, token)) {
      res.writeHead(403, { "content-type": "text/plain" }).end("forbidden");
      return;
    }
    const json = (value: unknown) => res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(value));

    if (req.method === "GET" && url.pathname === "/") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }).end(PAGE);
      return;
    }
    if (req.method === "GET" && url.pathname === "/status") return json(h.status());
    if (req.method === "POST" && url.pathname === "/speak") {
      const words = (await body(req)).trim().slice(0, 1000);
      if (words) h.speak(words);
      return json({ ok: !!words });
    }
    if (req.method === "POST" && url.pathname === "/command") {
      const name = (await body(req)).trim();
      if (name === "pause" || name === "resume" || name === "stop" || name === "save") {
        h.command(name);
        return json({ ok: true });
      }
      return json({ ok: false });
    }
    res.writeHead(404, { "content-type": "text/plain" }).end("not found");
  });
  server.listen(port, "0.0.0.0");
  return { close: () => server.close() };
}

// One page, no external files. Status is read every two seconds; the token rides in a header.
const PAGE = `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>The Dark</title>
<style>
  :root { color-scheme: dark; }
  body { margin: 0; padding: 18px; font: 16px/1.4 -apple-system, system-ui, sans-serif; background: #0b0b0d; color: #ddd; }
  h1 { font-size: 15px; letter-spacing: .12em; text-transform: uppercase; color: #888; margin: 0 0 12px; }
  .status { background: #151519; border-radius: 10px; padding: 12px 14px; margin-bottom: 14px; font-size: 14px; }
  .status div { margin: 2px 0; } .k { color: #777; } .said { color: #e9c08a; font-style: italic; }
  textarea { box-sizing: border-box; width: 100%; min-height: 96px; font: inherit; color: #eee; background: #151519; border: 1px solid #2a2a30; border-radius: 10px; padding: 10px; }
  button { font: inherit; border: 0; border-radius: 10px; padding: 12px 14px; margin: 8px 6px 0 0; background: #222228; color: #eee; }
  button.speak { background: #3a2a55; width: 100%; margin-right: 0; }
  button.stop { background: #4a1f1f; }
  .row { display: flex; flex-wrap: wrap; } .note { color: #777; font-size: 13px; margin-top: 10px; min-height: 1.2em; }
</style></head><body>
<h1>The Dark</h1>
<div class="status" id="status">connecting…</div>
<textarea id="words" placeholder="Speak. It reaches the contestant before its next screenshot."></textarea>
<button class="speak" id="speak">Speak</button>
<div class="row">
  <button data-c="pause">Pause</button><button data-c="resume">Resume</button><button data-c="save">Quick save</button><button class="stop" data-c="stop">Stop</button>
</div>
<div class="note" id="note"></div>
<script>
  const token = new URLSearchParams(location.search).get("t") || "";
  const headers = { "x-dark-token": token };
  const $ = (id) => document.getElementById(id);
  const note = (t) => { $("note").textContent = t; };
  function line(k, v, cls) { const d = document.createElement("div"); const s = document.createElement("span"); s.className = "k"; s.textContent = k + " "; d.append(s); const v2 = document.createElement("span"); if (cls) v2.className = cls; v2.textContent = v; d.append(v2); return d; }
  async function refresh() {
    try {
      const s = await (await fetch("status", { headers })).json();
      const box = $("status"); box.replaceChildren(
        line("", s.model + " · turn " + s.turn + " · " + s.state),
        line("spent", "$" + s.spent.toFixed(2) + " of $" + s.budget.toFixed(2)),
        line("last move", s.lastMove || "–"),
        line("last said", s.lastSaid ? "“" + s.lastSaid + "”" : "–", s.lastSaid ? "said" : ""),
        line("waiting to be read", String(s.queued)));
    } catch { $("status").textContent = "the harness isn't answering"; }
  }
  $("speak").onclick = async () => {
    const words = $("words").value.trim(); if (!words) return;
    const r = await (await fetch("speak", { method: "POST", headers, body: words })).json();
    if (r.ok) { $("words").value = ""; note("Queued for the next turn."); refresh(); }
  };
  for (const b of document.querySelectorAll("button[data-c]")) b.onclick = async () => {
    const c = b.dataset.c; if (c === "stop" && !confirm("Stop the run after this turn?")) return;
    await fetch("command", { method: "POST", headers, body: c }); note(c + " sent"); refresh();
  };
  refresh(); setInterval(refresh, 2000);
</script></body></html>`;
