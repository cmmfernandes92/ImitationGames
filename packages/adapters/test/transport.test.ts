import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEpisodeFeed, runEpisode } from "@ig/core/application";
import type { EventEnvelope } from "@ig/core/domain";
import type { FeedMessage } from "@ig/core/ports";
import { werewolf } from "@ig/werewolf";
import { FAMOUS_WOLVES, scriptedAgents } from "@ig/werewolf/scripted";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import { createMemoryEventStore } from "../src/memory-event-store.ts";
import { EpisodeBusyError, parseViewer, startTransport, type Transport } from "../src/transport/index.ts";

const staticDir = mkdtempSync(join(tmpdir(), "ig-static-"));
writeFileSync(join(staticDir, "index.html"), "<!doctype html><title>test page</title>");

let transport: Transport;
let gate: Promise<void> = Promise.resolve();
let busy = false;
const feed = createEpisodeFeed();

async function startEpisode(seed: string | undefined) {
  if (busy) throw new EpisodeBusyError();
  busy = true;
  const s = seed ?? "transport";
  const episodeId = `ws-${s}`;
  void gate.then(() =>
    runEpisode({
      module: werewolf,
      episodeId,
      seed: s,
      seats: FAMOUS_WOLVES,
      agents: scriptedAgents(FAMOUS_WOLVES, s),
      store: createMemoryEventStore(),
      clock: { now: () => "2026-10-26T12:00:00.000Z" },
      onEvent: feed.publish,
    }).finally(() => {
      busy = false;
    }),
  );
  return { episodeId };
}

beforeAll(async () => {
  transport = await startTransport({ feed, startEpisode, staticDir, port: 0 });
});
afterAll(async () => {
  await transport.close();
  rmSync(staticDir, { recursive: true, force: true });
});
afterEach(() => {
  gate = Promise.resolve();
});

const base = () => `http://127.0.0.1:${transport.port}`;

/** Connects a viewer and collects messages until the episode ends. */
function watch(viewer: string): { done: Promise<FeedMessage[]>; ready: Promise<void> } {
  const ws = new WebSocket(`ws://127.0.0.1:${transport.port}/ws?viewer=${viewer}`);
  const messages: FeedMessage[] = [];
  const ready = new Promise<void>((resolve) => ws.on("open", () => resolve()));
  const done = new Promise<FeedMessage[]>((resolve, reject) => {
    ws.on("message", (data) => {
      const message = JSON.parse(String(data)) as FeedMessage;
      messages.push(message);
      if (message.type === "event" && message.envelope.event.type === "episode_ended") {
        ws.close();
        resolve(messages);
      }
    });
    ws.on("error", reject);
  });
  return { done, ready };
}

const envelopes = (messages: FeedMessage[]) =>
  messages.flatMap((m) => (m.type === "event" ? [m.envelope] : [])) as EventEnvelope[];

describe("transport", () => {
  it("streams a live scripted match to each viewer through its own projection", async () => {
    let release!: () => void;
    gate = new Promise((resolve) => (release = resolve));
    const spectator = watch("spectator");
    const ghost = watch("seat:ghost");
    await Promise.all([spectator.ready, ghost.ready]);

    const res = await fetch(`${base()}/api/episodes`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ seed: "live" }),
    });
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ episodeId: "ws-live" });
    release();

    const [forSpectator, forGhost] = await Promise.all([spectator.done, ghost.done]);
    expect(forSpectator[0]).toEqual({ type: "hello", viewer: { kind: "spectator" } });
    expect(forSpectator).toContainEqual({ type: "episode", episodeId: "ws-live" });

    const spectatorEvents = envelopes(forSpectator);
    expect(spectatorEvents.every((e) => e.audience.spectator)).toBe(true);
    expect(spectatorEvents.some((e) => e.event.type === "reasoning")).toBe(false);

    const ghostEvents = envelopes(forGhost);
    for (const e of ghostEvents) {
      const seats = e.audience.seats;
      expect(seats === "all" || seats.includes("ghost")).toBe(true);
    }
    expect(ghostEvents.map((e) => e.seq)).toEqual([...ghostEvents.map((e) => e.seq)].sort((a, b) => a - b));
    expect(ghostEvents.at(-1)?.event.type).toBe("episode_ended");
  });

  it("sends a late viewer the backlog it may see", async () => {
    const late = watch("seat:akela");
    const messages = await Promise.race([
      late.done,
      new Promise<FeedMessage[]>((_, reject) => setTimeout(() => reject(new Error("no backlog")), 5000)),
    ]);
    expect(envelopes(messages)[0]?.event.type).toBe("episode_started");
  });

  it("refuses a second episode while one is running", async () => {
    let release!: () => void;
    gate = new Promise((resolve) => (release = resolve));
    const post = () => fetch(`${base()}/api/episodes`, { method: "POST", body: "{}" });
    expect((await post()).status).toBe(202);
    const second = await post();
    expect(second.status).toBe(409);
    release();
    await gate;
    await new Promise((resolve) => setTimeout(resolve, 200));
  });

  it("closes connections for unknown viewers", async () => {
    const ws = new WebSocket(`ws://127.0.0.1:${transport.port}/ws?viewer=seat:..%2F`);
    const code = await new Promise<number>((resolve) => ws.on("close", (c) => resolve(c)));
    expect(code).toBe(1008);
  });

  it("serves the built client and nothing outside it", async () => {
    const page = await fetch(`${base()}/`);
    expect(page.status).toBe(200);
    expect(await page.text()).toContain("test page");
    expect((await fetch(`${base()}/missing.js`)).status).toBe(404);
    // Decoded and normalised, the path stays inside the static folder, where no such file exists.
    const escape = await fetch(`${base()}/..%2F..%2Fetc%2Fpasswd`);
    expect(escape.status).toBe(404);
    expect(await escape.text()).not.toContain("root:");
    expect((await fetch(`${base()}/api/episodes`, { method: "DELETE" })).status).toBe(405);
  });

  it("parses viewers", () => {
    expect(parseViewer(null)).toEqual({ kind: "spectator" });
    expect(parseViewer("seat:white-fang")).toEqual({ kind: "seat", seat: "white-fang" });
    expect(parseViewer("seat:")).toBeUndefined();
    expect(parseViewer("god")).toBeUndefined();
  });
});
