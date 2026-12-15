import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEpisodeFeed, createSeatAgents, runEpisode } from "@ig/core/application";
import type { Seat } from "@ig/core/domain";
import type { Agent, FeedMessage, ModelProvider, ModelRequest } from "@ig/core/ports";
import { nextRequest, parseConfig, townHall } from "@ig/town-hall";
import { blindPictureNote, pictureNote, townHallPromptKit } from "@ig/town-hall/prompt";
import { scriptedTownHallAgents } from "@ig/town-hall/scripted";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import { createDeepSeekProvider } from "../src/deepseek-provider.ts";
import { createHostChannel, MAX_PICTURE_CHARS } from "../src/host-channel.ts";
import { createMemoryEventStore } from "../src/memory-event-store.ts";
import { providerSendsPictures } from "../src/providers.ts";
import { startTransport } from "../src/transport/index.ts";

const SEATS = ["haiku", "terra"].map((id) => ({ seatId: id, contestantId: id, displayName: id, agentKind: "scripted" as const }));
const request = (n: number) => ({ requestId: `ep:h${n}`, ...nextRequest(["haiku", "terra"]), options: ["haiku", "terra"] });

describe("the host channel (ADR 28)", () => {
  it("tells the page what is waiting, refuses an invalid answer, and resolves on a valid one", async () => {
    const channel = createHostChannel();
    const sent: FeedMessage[] = [];
    channel.attach((m) => sent.push(m));
    expect(sent).toEqual([{ type: "host_idle" }]);
    const answer = channel.decide(request(1));
    expect(sent.at(-1)).toEqual({ type: "host_waiting", requestId: "ep:h1", kind: "next", options: ["haiku", "terra"] });
    channel.receive({ type: "host_answer", requestId: "ep:h1", answer: { do: "floor", seat: "nobody" } });
    expect(sent.at(-1)?.type).toBe("host_error");
    channel.receive({ type: "host_answer", requestId: "ep:h9", answer: { do: "close" } });
    expect(sent.at(-1)).toEqual({ type: "host_error", message: "nothing is waiting for that answer" });
    channel.receive({ type: "host_answer", requestId: "ep:h1", answer: { do: "floor", seat: "terra" } });
    expect(await answer).toEqual({ do: "floor", seat: "terra" });
    expect(sent.at(-1)).toEqual({ type: "host_idle" });
  });

  it("tells a page that reconnects what is still waiting", () => {
    const channel = createHostChannel();
    void channel.decide(request(1));
    const later: FeedMessage[] = [];
    channel.attach((m) => later.push(m));
    expect(later).toEqual([{ type: "host_waiting", requestId: "ep:h1", kind: "next", options: ["haiku", "terra"] }]);
  });

  it("is not ready until host_ready, and clears ready on detach or re-attach", async () => {
    const channel = createHostChannel();
    let ready = false;
    const waiting = channel.whenReady().then(() => (ready = true));
    expect(channel.ready).toBe(false);
    channel.attach(() => {});
    await Promise.resolve();
    expect(channel.ready).toBe(false);
    expect(ready).toBe(false);

    channel.receive({ type: "host_ready" });
    await waiting;
    expect(channel.ready).toBe(true);
    expect(ready).toBe(true);
    await channel.whenReady(); // at once, once ready

    channel.detach();
    expect(channel.ready).toBe(false);
    let readyAgain = false;
    const waitingAgain = channel.whenReady().then(() => (readyAgain = true));
    channel.attach(() => {});
    await Promise.resolve();
    expect(readyAgain).toBe(false);
    channel.receive({ type: "host_ready" });
    await waitingAgain;
    expect(readyAgain).toBe(true);
  });

  it("queues commands, each taken once, and stops waiting on abort", async () => {
    const channel = createHostChannel();
    channel.receive({ type: "host_command", command: { do: "close" } });
    expect(channel.takeCommand()).toEqual({ do: "close" });
    expect(channel.takeCommand()).toBeUndefined();
    const controller = new AbortController();
    const waiting = channel.decide(request(2), { signal: controller.signal });
    controller.abort(new Error("stopped"));
    await expect(waiting).rejects.toThrow("stopped");
  });

  describe("host pictures", () => {
    const picA = { mediaType: "image/jpeg" as const, data: "AAAA" };
    const picB = { mediaType: "image/png" as const, data: "BBBB" };

    afterEach(() => vi.unstubAllGlobals());

    it("accepts a picture on Send or TALK, hands it to each listed seat once, and replaces older pending pictures", async () => {
      const seen: unknown[] = [];
      const channel = createHostChannel({ pictures: { seats: ["haiku", "terra"], onPicture: (p) => seen.push(p) } });
      const sent: FeedMessage[] = [];
      channel.attach((m) => sent.push(m));

      const first = channel.decide(request(1));
      channel.receive({ type: "host_answer", requestId: "ep:h1", answer: { do: "say", text: "Look at this." }, picture: picA });
      expect(await first).toEqual({ do: "say", text: "Look at this." });
      expect(seen).toEqual([picA]);

      // haiku takes picA once; terra still hasn't taken it.
      expect(channel.takePicture("haiku")).toEqual(picA);
      expect(channel.takePicture("haiku")).toBeUndefined();

      // A newer picture on TALK replaces picA for terra, and queues picB for haiku too.
      const second = channel.decide(request(2));
      channel.receive({ type: "host_answer", requestId: "ep:h2", answer: { do: "floor", seat: "terra" }, picture: picB });
      expect(await second).toEqual({ do: "floor", seat: "terra" });
      expect(channel.takePicture("terra")).toEqual(picB);
      expect(channel.takePicture("terra")).toBeUndefined();
      expect(channel.takePicture("haiku")).toEqual(picB);
      expect(channel.takePicture("haiku")).toBeUndefined();
    });

    it("refuses pictures when disabled, on Close, with bad mediaType, bad base64 or oversized data, keeping the request waiting", async () => {
      const disabled = createHostChannel();
      const disabledSent: FeedMessage[] = [];
      disabled.attach((m) => disabledSent.push(m));
      const waitingDisabled = disabled.decide(request(1));
      disabled.receive({ type: "host_answer", requestId: "ep:h1", answer: { do: "say", text: "Hi." }, picture: picA });
      expect(disabledSent.at(-1)).toEqual({ type: "host_error", message: "this run doesn't take pictures" });
      // Request is still waiting and can still be answered without a picture.
      disabled.receive({ type: "host_answer", requestId: "ep:h1", answer: { do: "close" } });
      expect(await waitingDisabled).toEqual({ do: "close" });

      const channel = createHostChannel({ pictures: { seats: ["haiku"] } });
      const sent: FeedMessage[] = [];
      channel.attach((m) => sent.push(m));
      const waiting = channel.decide(request(2));

      // Picture on Close is refused.
      channel.receive({ type: "host_answer", requestId: "ep:h2", answer: { do: "close" }, picture: picA });
      expect(sent.at(-1)).toMatchObject({ type: "host_error", message: expect.stringContaining("not Close") });

      // Bad mediaType is refused.
      channel.receive({ type: "host_answer", requestId: "ep:h2", answer: { do: "say", text: "Hi." }, picture: { mediaType: "image/gif", data: "AAAA" } });
      expect(sent.at(-1)).toMatchObject({ type: "host_error", message: expect.stringContaining("mediaType") });

      // Bad base64 is refused.
      channel.receive({ type: "host_answer", requestId: "ep:h2", answer: { do: "say", text: "Hi." }, picture: { mediaType: "image/jpeg", data: "not base64!" } });
      expect(sent.at(-1)).toMatchObject({ type: "host_error", message: expect.stringContaining("base64") });

      // Oversized data (> 5 MB) is refused.
      channel.receive({
        type: "host_answer",
        requestId: "ep:h2",
        answer: { do: "say", text: "Hi." },
        picture: { mediaType: "image/jpeg", data: "A".repeat(MAX_PICTURE_CHARS + 4) },
      });
      expect(sent.at(-1)).toMatchObject({ type: "host_error", message: expect.stringContaining("5 MB") });

      // Nothing queued, and the request is still waiting and accepts a valid answer.
      expect(channel.takePicture("haiku")).toBeUndefined();
      channel.receive({ type: "host_answer", requestId: "ep:h2", answer: { do: "close" } });
      expect(await waiting).toEqual({ do: "close" });
    });

    it("wires DeepSeek to receive only the blind note and never an image, while a vision provider receives the image", async () => {
      const seats: Seat[] = [
        { seatId: "kimipro", contestantId: "kimi-pro", displayName: "Kimi Pro", agentKind: "ai", binding: { provider: "kimi", model: "kimi-k3.1-pro" } },
        { seatId: "deepseekpro", contestantId: "deepseek-pro", displayName: "DeepSeek Pro", agentKind: "ai", binding: { provider: "deepseek", model: "deepseek-v4-pro" } },
      ];
      const channel = createHostChannel({ pictures: { seats: seats.map((s) => s.seatId) } });
      const kimiCalls: ModelRequest[] = [];
      const kimiProvider: ModelProvider = {
        name: "kimi",
        async complete(call) {
          kimiCalls.push(call);
          return {
            model: call.model,
            text: '{"speak":{"text":"I see the picture.","mentions":[]}}',
            stopReason: "end_turn",
            usage: { input: 10, output: 5, cacheRead: 0, cacheWrite: 0 },
            costUsd: 0,
            latencyMs: 1,
          };
        },
      };
      // Real DeepSeek adapter (which throws a fatal ModelCallError if `call.images` is non-empty), with mocked fetch.
      const deepseekBodies: Record<string, unknown>[] = [];
      vi.stubGlobal(
        "fetch",
        vi.fn(async (_url: string, init: { body: string }) => {
          deepseekBodies.push(JSON.parse(init.body));
          return new Response(
            JSON.stringify({
              status: "completed",
              output: [{ type: "message", content: [{ type: "output_text", text: '{"speak":{"text":"What does it show?","mentions":[]}}' }] }],
              usage: { input_tokens: 10, output_tokens: 5 },
            }),
            { status: 200 },
          );
        }),
      );
      const deepseekProvider = createDeepSeekProvider({ apiKey: "k" });
      const aiBySeat = new Map(seats.map((s) => [s.seatId, s]));
      const config = parseConfig({ kind: "gathering", hostName: "The Dark" });
      const fatal: Error[] = [];
      const agents = createSeatAgents({
        episodeId: "th-pic",
        seats,
        providers: { kimi: kimiProvider, deepseek: deepseekProvider },
        kit: townHallPromptKit(config, seats.map((s) => s.seatId)),
        minds: {},
        contestantNames: { kimipro: "Kimi K3.1 Pro", deepseekpro: "DeepSeek V4 Pro" },
        maxOutputTokens: 1000,
        onFatal: (e) => fatal.push(e),
        takePicture: (seatId) => {
          const image = channel.takePicture(seatId);
          if (!image) return undefined;
          const seat = aiBySeat.get(seatId);
          return seat?.binding && providerSendsPictures(seat.binding.provider)
            ? { image, note: pictureNote(config.hostName) }
            : { note: blindPictureNote(config.hostName) };
        },
        other: () => {
          throw new Error("unused");
        },
      });

      let step = 0;
      channel.attach((m) => {
        if (m.type !== "host_waiting") return;
        step += 1;
        if (step === 1) channel.receive({ type: "host_answer", requestId: m.requestId, answer: { do: "floor", seat: "kimipro" }, picture: picA });
        else if (step === 2) channel.receive({ type: "host_answer", requestId: m.requestId, answer: { do: "floor", seat: "deepseekpro" } });
        else channel.receive({ type: "host_answer", requestId: m.requestId, answer: { do: "close" } });
      });

      const result = await runEpisode({
        module: townHall,
        episodeId: "th-pic",
        seed: "pic",
        config,
        seats,
        agents,
        store: createMemoryEventStore(),
        clock: { now: () => "2026-12-10T00:00:00.000Z" },
        host: channel,
      });

      expect(result.ending.kind).toBe("closed");
      expect(fatal).toEqual([]);
      // Kimi got the image + seeing note.
      expect(kimiCalls).toHaveLength(1);
      expect(kimiCalls[0]!.images).toEqual([picA]);
      expect(kimiCalls[0]!.user.at(-1)?.text).toBe(pictureNote("The Dark"));
      // DeepSeek got the blind note and NO image (so its adapter didn't fatally refuse).
      expect(deepseekBodies).toHaveLength(1);
      expect(deepseekBodies[0]!.input).toContain(blindPictureNote("The Dark"));
      expect(JSON.stringify(deepseekBodies[0])).not.toContain(picA.data);
    });
  });

  describe("over the WebSocket", () => {
    const staticDir = mkdtempSync(join(tmpdir(), "ig-host-"));
    afterAll(() => rmSync(staticDir, { recursive: true, force: true }));

    it("lets a new host page take over, waits for host_ready before any model call, and refuses host when a run has no host", async () => {
      const feed = createEpisodeFeed();
      const channel = createHostChannel();
      const transport = await startTransport({ feed, startEpisode: async () => ({ episodeId: "x" }), staticDir, port: 0, hostChannel: channel });
      const noHostTransport = await startTransport({ feed: createEpisodeFeed(), startEpisode: async () => ({ episodeId: "x" }), staticDir, port: 0 });
      try {
        // A run without a host channel still refuses ?viewer=host with "this run has no host".
        const rejected = new WebSocket(`ws://127.0.0.1:${noHostTransport.port}/ws?viewer=host`);
        const noHostMsg = await new Promise<FeedMessage>((resolve) => rejected.on("message", (data) => resolve(JSON.parse(String(data)) as FeedMessage)));
        expect(noHostMsg).toEqual({ type: "error", message: "this run has no host" });

        // Stage the episode and gate runEpisode behind channel.whenReady(), just as apps/server/src/main.ts does.
        const store = createMemoryEventStore();
        feed.stage({ episodeId: "hall-ws", moduleId: townHall.id, seats: SEATS });
        let agentCalls = 0;
        const baseAgents = scriptedTownHallAgents(SEATS, "ws");
        const agents: Record<string, Agent> = Object.fromEntries(
          SEATS.map((s): [string, Agent] => [
            s.seatId,
            {
              async act(view, req, opts) {
                agentCalls += 1;
                return baseAgents[s.seatId]!.act(view, req, opts);
              },
            },
          ]),
        );
        const episodeRun = channel.whenReady().then(() =>
          runEpisode({
            module: townHall,
            episodeId: "hall-ws",
            seed: "ws",
            seats: SEATS,
            agents,
            store,
            clock: { now: () => "t" },
            host: channel,
            onEvent: feed.publish,
          }),
        );

        // First host connects: receives `staged`, but nothing starts and no agent is called before host_ready.
        const first = new WebSocket(`ws://127.0.0.1:${transport.port}/ws?viewer=host`);
        const firstMsgs: FeedMessage[] = [];
        const firstClosed = new Promise<void>((resolve) => first.on("close", () => resolve()));
        const firstStaged = new Promise<void>((resolve) => {
          first.on("message", (data) => {
            const m = JSON.parse(String(data)) as FeedMessage;
            firstMsgs.push(m);
            if (m.type === "staged") resolve();
          });
        });
        await firstStaged;
        expect(firstMsgs).toContainEqual({ type: "staged", episodeId: "hall-ws", moduleId: "town-hall", seats: SEATS });
        expect(channel.attached).toBe(true);
        expect(channel.ready).toBe(false);
        expect(agentCalls).toBe(0);
        expect(store.getEpisode("hall-ws")).toBeUndefined();

        // Second host connects and takes over: first gets "another host page took over" and closes; second stays attached.
        const second = new WebSocket(`ws://127.0.0.1:${transport.port}/ws?viewer=host`);
        const got: FeedMessage[] = [];
        let answers = 0;
        const secondStaged = new Promise<void>((resolve) => {
          second.on("message", (data) => {
            const m = JSON.parse(String(data)) as FeedMessage;
            got.push(m);
            if (m.type === "staged") resolve();
          });
        });
        const ended = new Promise<void>((resolve) => {
          second.on("message", (data) => {
            const m = JSON.parse(String(data)) as FeedMessage;
            if (m.type === "host_waiting") {
              const answer = answers++ === 0 ? { do: "floor", seat: "terra" } : { do: "close" };
              second.send(JSON.stringify({ type: "host_answer", requestId: m.requestId, answer }));
            }
            if (m.type === "event" && m.envelope.event.type === "episode_ended") resolve();
          });
        });
        await Promise.all([firstClosed, secondStaged]);
        expect(firstMsgs).toContainEqual({ type: "error", message: "another host page took over" });
        expect(channel.attached).toBe(true);
        expect(channel.ready).toBe(false);
        // Still zero model calls and no stored episode before the new host presses START (host_ready).
        expect(agentCalls).toBe(0);
        expect(store.getEpisode("hall-ws")).toBeUndefined();

        // Second host presses START -> sends host_ready -> episode runs to completion.
        second.send(JSON.stringify({ type: "host_ready" }));
        const result = await episodeRun;
        await ended;
        expect(agentCalls).toBe(1);
        expect(result.ending.kind).toBe("closed");
        expect(result.events.filter((e) => e.event.type === "utterance").map((e) => (e.event as { seat: string }).seat)).toEqual(["terra"]);
        expect(got.filter((m) => m.type === "host_waiting")).toHaveLength(2);
        second.close();
      } finally {
        await transport.close();
        await noHostTransport.close();
      }
    });
  });
});
