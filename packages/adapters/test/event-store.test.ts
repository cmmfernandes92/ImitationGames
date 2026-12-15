import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runEpisode } from "@ig/core/application";
import { everyone, foldEvents, privateTo, type EventEnvelope } from "@ig/core/domain";
import type { EventStore, NewEpisode } from "@ig/core/ports";
import { werewolf } from "@ig/werewolf";
import { FAMOUS_WOLVES, scriptedAgents } from "@ig/werewolf/scripted";
import { afterAll, describe, expect, it } from "vitest";
import { createMemoryEventStore } from "../src/memory-event-store.ts";
import { createSqliteEventStore } from "../src/sqlite-event-store.ts";

const episode = (episodeId: string): NewEpisode => ({
  episodeId,
  moduleId: "m",
  rulesetVersion: "v1",
  seed: "s",
  config: { a: 1 },
  seats: FAMOUS_WOLVES.slice(0, 2),
  createdAt: "2026-10-26T12:00:00.000Z",
});

const envelope = (episodeId: string, seq: number, extra: Partial<EventEnvelope> = {}): EventEnvelope => ({
  id: `${episodeId}:${seq}`,
  episodeId,
  seq,
  at: { round: 1, phase: "night" },
  audience: seq % 2 ? everyone : privateTo("akela"),
  event: { type: "thing", n: seq, nested: { list: [1, "two"] } } as never,
  ...extra,
});

const stores: [string, () => EventStore][] = [
  ["memory", createMemoryEventStore],
  ["sqlite", () => createSqliteEventStore(":memory:")],
];

describe.each(stores)("%s event store contract", (_name, create) => {
  it("round-trips episodes and envelopes exactly", () => {
    const store = create();
    store.createEpisode(episode("e1"));
    const written = [1, 2, 3].map((seq) => envelope("e1", seq));
    for (const e of written) store.append(e);
    expect(store.readEvents("e1")).toEqual(written);
    expect(store.getEpisode("e1")).toMatchObject({ ...episode("e1"), status: "running" });
  });

  it("keeps seq contiguous from 1: no gaps, no repeats", () => {
    const store = create();
    store.createEpisode(episode("e1"));
    expect(() => store.append(envelope("e1", 2))).toThrow(/expected seq 1/);
    store.append(envelope("e1", 1));
    expect(() => store.append(envelope("e1", 1))).toThrow(/expected seq 2/);
  });

  it("refuses events for unknown episodes and after the episode has ended", () => {
    const store = create();
    expect(() => store.append(envelope("nope", 1))).toThrow(/unknown episode/);
    store.createEpisode(episode("e1"));
    store.append(envelope("e1", 1));
    store.finishEpisode("e1", { kind: "closed", reason: "done" }, "2026-10-26T13:00:00.000Z");
    expect(() => store.append(envelope("e1", 2))).toThrow(/has ended/);
    expect(store.getEpisode("e1")).toMatchObject({
      status: "ended",
      ending: { kind: "closed", reason: "done" },
      endedAt: "2026-10-26T13:00:00.000Z",
    });
  });

  it("keeps episodes apart and lists them", () => {
    const store = create();
    store.createEpisode(episode("e1"));
    store.createEpisode(episode("e2"));
    store.append(envelope("e1", 1));
    store.append(envelope("e2", 1));
    store.append(envelope("e2", 2));
    expect(store.readEvents("e1")).toHaveLength(1);
    expect(store.readEvents("e2")).toHaveLength(2);
    expect(store.listEpisodes().map((e) => e.episodeId)).toEqual(["e1", "e2"]);
    expect(() => store.createEpisode(episode("e1"))).toThrow();
  });

  it("keeps a linked episode's match, and gives it its match's canon flag and lock (ADR 11, ADR 28)", () => {
    const store = create();
    store.createEpisode(episode("match"));
    store.createEpisode({ ...episode("after"), linkedTo: "match", canon: true });
    expect(store.getEpisode("after")?.linkedTo).toBe("match");
    expect(store.getEpisode("after")?.canon).toBeUndefined(); // its own flag is ignored: the match isn't canon
    store.setCanon("match", true);
    expect(store.getEpisode("after")?.canon).toBe(true);
    expect(store.listEpisodes().find((e) => e.episodeId === "after")?.canon).toBe(true);
    expect(() => store.setCanon("after", false)).toThrow(/follows the canon flag of its match match/);
    expect(store.lockCanon("after", "session-1")).toBe(true);
    expect(store.getEpisode("match")?.canonLockedBy).toBe("session-1");
    expect(store.getEpisode("after")?.canonLockedBy).toBe("session-1");
  });

  it("stores a whole match that folds back to the same state", async () => {
    const store = create();
    const result = await runEpisode({
      module: werewolf,
      episodeId: "match",
      seed: "store",
      seats: FAMOUS_WOLVES,
      agents: scriptedAgents(FAMOUS_WOLVES, "store"),
      store,
      clock: { now: () => "2026-10-26T12:00:00.000Z" },
    });
    const stored = store.readEvents("match");
    expect(stored).toEqual(result.events);
    expect(foldEvents(werewolf, FAMOUS_WOLVES, stored as never)).toEqual(result.state);
    expect(store.getEpisode("match")?.ending).toEqual(result.ending);
  });
});

describe("sqlite event store on disk", () => {
  const dir = mkdtempSync(join(tmpdir(), "ig-store-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("persists across connections", () => {
    const file = join(dir, "match.db");
    const first = createSqliteEventStore(file);
    first.createEpisode(episode("e1"));
    first.append(envelope("e1", 1));
    first.close();
    const second = createSqliteEventStore(file);
    expect(second.readEvents("e1")).toEqual([envelope("e1", 1)]);
    second.close();
  });
});
