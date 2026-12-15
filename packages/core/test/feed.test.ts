import { describe, expect, it } from "vitest";
import { createEpisodeFeed } from "../src/application/index.ts";
import { everyone, privateTo, type Audience, type EventEnvelope } from "../src/domain/index.ts";
import type { FeedMessage } from "../src/ports/index.ts";

const env = (episodeId: string, seq: number, audience: Audience): EventEnvelope => ({
  id: `${episodeId}:${seq}`,
  episodeId,
  seq,
  at: { round: 1, phase: "p" },
  audience,
  event: { type: `t${seq}` },
});

const eventTypes = (messages: FeedMessage[]) =>
  messages.flatMap((m) => (m.type === "event" ? [m.envelope.event.type] : m.type === "episode" ? [`episode:${m.episodeId}`] : []));

describe("live episode feed", () => {
  it("sends a late subscriber the backlog it may see, then live events", () => {
    const feed = createEpisodeFeed();
    feed.publish(env("e1", 1, everyone));
    feed.publish(env("e1", 2, privateTo("a")));
    const forB: FeedMessage[] = [];
    feed.subscribe({ kind: "seat", seat: "b" }, (m) => forB.push(m));
    feed.publish(env("e1", 3, everyone));
    feed.publish(env("e1", 4, privateTo("a")));
    expect(forB[0]).toEqual({ type: "hello", viewer: { kind: "seat", seat: "b" } });
    expect(eventTypes(forB)).toEqual(["episode:e1", "t1", "t3"]);
  });

  it("filters per viewer: a seat gets its private events, the spectator never gets private reasoning", () => {
    const feed = createEpisodeFeed();
    const forA: FeedMessage[] = [];
    const forSpectator: FeedMessage[] = [];
    feed.subscribe({ kind: "seat", seat: "a" }, (m) => forA.push(m));
    feed.subscribe({ kind: "spectator" }, (m) => forSpectator.push(m));
    feed.publish(env("e1", 1, everyone));
    feed.publish(env("e1", 2, privateTo("a")));
    expect(eventTypes(forA)).toEqual(["episode:e1", "t1", "t2"]);
    expect(eventTypes(forSpectator)).toEqual(["episode:e1", "t1"]);
  });

  it("announces a new episode and drops the old backlog", () => {
    const feed = createEpisodeFeed();
    feed.publish(env("e1", 1, everyone));
    feed.publish(env("e2", 1, everyone));
    const late: FeedMessage[] = [];
    feed.subscribe({ kind: "spectator" }, (m) => late.push(m));
    expect(eventTypes(late)).toEqual(["episode:e2", "t1"]);
  });

  it("stops sending after unsubscribe", () => {
    const feed = createEpisodeFeed();
    const got: FeedMessage[] = [];
    const unsubscribe = feed.subscribe({ kind: "spectator" }, (m) => got.push(m));
    unsubscribe();
    feed.publish(env("e1", 1, everyone));
    expect(got.map((m) => m.type)).toEqual(["hello", "caught_up"]);
  });

  it("marks the end of the backlog, so a host's page can catch up at once (ADR 28)", () => {
    const feed = createEpisodeFeed();
    feed.publish(env("e1", 1, everyone));
    const got: FeedMessage[] = [];
    feed.subscribe({ kind: "host" }, (m) => got.push(m));
    feed.publish(env("e1", 2, everyone));
    expect(got.map((m) => (m.type === "event" ? m.envelope.event.type : m.type))).toEqual(["hello", "episode", "t1", "caught_up", "t2"]);
  });
});
