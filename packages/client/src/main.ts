/**
 * The walking skeleton's page: proves the WebSocket works by listing the live episode's
 * events through the chosen viewer's projection. It imports only types from the core.
 */
import type { Audience, EventEnvelope, Seat } from "@ig/core/domain";
import type { FeedMessage } from "@ig/core/ports";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const statusEl = $<HTMLSpanElement>("status");
const viewerEl = $<HTMLSelectElement>("viewer");
const seedEl = $<HTMLInputElement>("seed");
const runEl = $<HTMLButtonElement>("run");
const paceEl = $<HTMLSelectElement>("pace");
const summaryEl = $<HTMLParagraphElement>("summary");
const listEl = $<HTMLOListElement>("events");

let socket: WebSocket | undefined;
let names = new Map<string, string>();
let episodeId = "";
let shown = 0;
const queue: EventEnvelope[] = [];
let timer: number | undefined;

function connect(): void {
  socket?.close();
  const url = new URL("/ws", location.href);
  url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
  url.searchParams.set("viewer", viewerEl.value);
  const ws = new WebSocket(url);
  socket = ws;
  setStatus("connecting");
  ws.onopen = () => setStatus("open");
  ws.onclose = () => {
    if (socket !== ws) return;
    setStatus("closed");
    setTimeout(() => socket === ws && connect(), 1500);
  };
  ws.onmessage = (message) => receive(JSON.parse(String(message.data)) as FeedMessage);
}

function receive(message: FeedMessage): void {
  switch (message.type) {
    case "hello":
      reset("");
      break;
    case "episode":
      reset(message.episodeId);
      break;
    case "event":
      queue.push(message.envelope);
      drain();
      break;
    case "error":
      summaryEl.textContent = `Error: ${message.message}`;
      break;
  }
}

function reset(id: string): void {
  episodeId = id;
  shown = 0;
  queue.length = 0;
  listEl.replaceChildren();
  updateSummary();
}

/** Pacing is a presentation concern: the engine never waits, the page reveals at its own speed. */
function drain(): void {
  if (timer !== undefined) return;
  const pace = Number(paceEl.value);
  const step = () => {
    const next = queue.shift();
    if (!next) {
      timer = undefined;
      return;
    }
    render(next);
    timer = pace > 0 ? window.setTimeout(step, pace) : undefined;
    if (pace === 0) step();
  };
  step();
}

function render(envelope: EventEnvelope): void {
  const event = envelope.event as { type: string } & Record<string, unknown>;
  if (event.type === "episode_started") learnSeats(event.seats as Seat[]);

  const li = document.createElement("li");
  if (event.type === "phase_started" || event.type === "episode_ended") li.className = "phase";
  li.append(
    cell("seq", `#${envelope.seq}`),
    cell("at", `R${envelope.at.round} · ${envelope.at.phase}`),
    cell("type", event.type),
    cell("text", describe(event)),
    audienceCell(envelope.audience),
  );
  listEl.append(li);
  shown++;
  updateSummary();
  if (window.scrollY + window.innerHeight >= document.body.scrollHeight - 80) li.scrollIntoView({ block: "end" });
}

function cell(className: string, text: string): HTMLSpanElement {
  const span = document.createElement("span");
  span.className = className;
  span.textContent = text;
  return span;
}

function audienceCell(audience: Audience): HTMLSpanElement {
  if (audience.seats === "all") return cell("audience", "everyone");
  const seats = audience.seats.map(name).join(", ");
  if (!seats) return cell("audience spectator", "spectator only");
  return cell(audience.spectator ? "audience" : "audience private", audience.spectator ? `${seats} + spectator` : `${seats} only`);
}

/** A generic line for any module's event: its fields, with seat ids shown as names. */
function describe(event: Record<string, unknown>): string {
  const hidden = new Set(["type", "requestId", "seats", "conversationId"]);
  return Object.entries(event)
    .filter(([key, value]) => !hidden.has(key) && !(Array.isArray(value) && value.length === 0))
    .map(([key, value]) => `${key}: ${show(value)}`)
    .join(" · ");
}

function show(value: unknown): string {
  if (typeof value === "string") return name(value);
  if (Array.isArray(value)) return `[${value.map(show).join(", ")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value)
      .map(([k, v]) => `${name(k)}: ${show(v)}`)
      .join(", ")}}`;
  }
  return String(value);
}

function name(id: string): string {
  return names.get(id) ?? id;
}

function learnSeats(seats: readonly Seat[]): void {
  names = new Map(seats.map((s) => [s.seatId, s.displayName]));
  const current = viewerEl.value;
  viewerEl.replaceChildren(new Option("Spectator", "spectator"), ...seats.map((s) => new Option(`Seat: ${s.displayName}`, `seat:${s.seatId}`)));
  viewerEl.value = [...viewerEl.options].some((o) => o.value === current) ? current : "spectator";
}

function updateSummary(): void {
  summaryEl.textContent = episodeId
    ? `${episodeId} · ${shown} events visible to ${viewerEl.selectedOptions[0]?.text ?? "spectator"}`
    : "Waiting for an episode…";
}

function setStatus(state: "connecting" | "open" | "closed"): void {
  statusEl.dataset.state = state;
  statusEl.textContent = state;
}

$<HTMLFormElement>("controls").addEventListener("submit", async (e) => {
  e.preventDefault();
  runEl.disabled = true;
  try {
    const res = await fetch("/api/episodes", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ seed: seedEl.value }),
    });
    if (!res.ok) summaryEl.textContent = `Couldn't start: ${((await res.json()) as { error: string }).error}`;
  } finally {
    runEl.disabled = false;
  }
});

viewerEl.addEventListener("change", connect);
connect();
