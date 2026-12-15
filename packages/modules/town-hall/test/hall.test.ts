import { matchLog, matchRecord, seatNames } from "@ig/core/application";
import { seatCanSee, type EventEnvelope } from "@ig/core/domain";
import { describe, expect, it } from "vitest";
import { countWords, cutAtSentence, parseConfig, RULES, type TownHallEvent } from "../src/index.ts";
import { speakRequest } from "../src/domain/requests.ts";
import { describeTownHallEvent } from "../src/presentation/index.ts";
import { townHallPromptKit } from "../src/prompt/index.ts";
import { scriptedHost } from "../src/scripted.ts";
import { AFTERMATH, play, saying, SEATS } from "./harness.ts";

const types = (events: readonly EventEnvelope[]) => events.map((e) => e.event.type).filter((t) => !["episode_started", "phase_started", "episode_ended"].includes(t));
const of = <T extends TownHallEvent["type"]>(events: readonly EventEnvelope[], type: T) =>
  events.flatMap((e) => (e.event.type === type ? [e.event as Extract<TownHallEvent, { type: T }>] : []));

describe("the town hall (ADR 28)", () => {
  it("cites rules that exist", () => {
    expect(new Set(RULES.map((r) => r.id)).size).toBe(RULES.length);
  });

  describe("config", () => {
    it("defaults by kind: a gathering is moderated, an aftermath in turn with a longer word limit", () => {
      expect(parseConfig({})).toMatchObject({ kind: "gathering", floor: "moderated", words: { asked: 100, cut: 150 } });
      expect(parseConfig({}).budget).toBeUndefined(); // one turn per seat, counted at setup
      const after = parseConfig(AFTERMATH);
      expect(after).toMatchObject({ kind: "aftermath", floor: "in-turn", words: { asked: 200, cut: 300 } });
    });
    it("refuses what can't be: an aftermath without its match, a gathering with one, a cut below the ask, `then` without in turn", () => {
      expect(() => parseConfig({ kind: "aftermath" })).toThrow(/needs its match/);
      expect(() => parseConfig({ kind: "gathering", match: AFTERMATH.match })).toThrow(/linked to no match/);
      expect(() => parseConfig({ words: { asked: 100, cut: 50 } })).toThrow(/below/);
      expect(() => parseConfig({ floor: "moderated", then: "moderated" })).toThrow(/only follows/);
    });
  });

  describe("in turn (TH-FLOOR-2)", () => {
    it("gives every seat the floor once, in the order, then closes; the host is never asked", async () => {
      const host = scriptedHost([]);
      const { events, ending } = await play({ config: { floor: "in-turn", order: ["terra", "haiku", "hydrogen"] }, host });
      expect(of(events, "utterance").map((u) => u.seat)).toEqual(["terra", "haiku", "hydrogen"]);
      expect(of(events, "town_hall_closed")).toEqual([{ type: "town_hall_closed", by: "turns" }]);
      expect(host.asked).toEqual([]);
      expect(ending.kind).toBe("closed");
    });
    it("runs headless, with no host at all", async () => {
      const { ending } = await play({ config: AFTERMATH });
      expect(ending.kind).toBe("closed");
    });
    it("switches to moderated when everyone has spoken, if the config says so", async () => {
      const host = scriptedHost([{ do: "floor", seat: "terra" }, { do: "close" }]);
      // Going on moderated, the default budget is two turns per seat, so the in-turn round leaves room for the host.
      const { events } = await play({ config: { ...AFTERMATH, then: "moderated" }, host });
      expect(of(events, "town_hall_opened")[0]?.budget).toBe(6);
      expect(types(events).slice(-5)).toEqual(["utterance", "floor_policy_changed", "floor_granted", "utterance", "town_hall_closed"]);
      expect(events.find((e) => e.event.type === "floor_policy_changed")?.event).toMatchObject({ to: "moderated", by: "rules" });
    });
    it("takes a host command at the next floor decision: close, or switch to moderated (TH-FLOOR-3)", async () => {
      const closing = scriptedHost([]);
      closing.send({ do: "close" });
      const closed = await play({ config: { floor: "in-turn" }, host: closing });
      expect(of(closed.events, "utterance")).toHaveLength(0);
      expect(of(closed.events, "town_hall_closed")[0]?.by).toBe("host");

      const switching = scriptedHost([{ do: "floor", seat: "hydrogen" }, { do: "close" }]);
      switching.send({ do: "switch", to: "moderated" });
      const switched = await play({ config: { floor: "in-turn" }, host: switching });
      expect(switched.events.find((e) => e.event.type === "floor_policy_changed")?.event).toMatchObject({ by: "host" });
      expect(of(switched.events, "utterance").map((u) => u.seat)).toEqual(["hydrogen"]);
    });
  });

  describe("moderated (TH-FLOOR-1)", () => {
    it("asks the host what comes next: it speaks, gives the floor, closes", async () => {
      const host = scriptedHost([{ do: "say", text: "Welcome." }, { do: "floor", seat: "hydrogen" }, { do: "floor", seat: "haiku" }, { do: "close" }]);
      const { events } = await play({ host });
      expect(types(events)).toEqual(["town_hall_opened", "host_spoke", "floor_granted", "utterance", "floor_granted", "utterance", "town_hall_closed"]);
      expect(host.asked).toEqual(["th-hall:h1", "th-hall:h2", "th-hall:h3", "th-hall:h4"]);
    });
    it("needs a host: without one the episode aborts at the first question", async () => {
      const { ending } = await play();
      expect(ending.kind === "aborted" && ending.reason).toMatch(/no host/);
    });
    it("closes when the budget is spent (TH-BUDGET-1)", async () => {
      const host = scriptedHost(Array.from({ length: 10 }, () => ({ do: "floor" as const, seat: "terra" })));
      const { events } = await play({ config: { budget: 2 }, host });
      expect(of(events, "utterance")).toHaveLength(2);
      expect(of(events, "town_hall_closed")[0]?.by).toBe("budget");
    });
    it("opens with the host's line when the config has one", async () => {
      const { events } = await play({ config: { opening: "Each of you, once." , floor: "in-turn" } });
      expect(of(events, "host_spoke")[0]?.text).toBe("Each of you, once.");
    });
  });

  describe("speaking (TH-SPEAK, TH-WORDS)", () => {
    const one = (agent: ReturnType<typeof saying>) => ({ haiku: agent, terra: agent, hydrogen: agent });
    it("keeps mentions of seats present only, once each", async () => {
      const { events } = await play({ config: { floor: "in-turn" }, agents: one(saying("Hello.", ["terra", "terra", "nobody"])) });
      expect(of(events, "utterance")[0]?.mentions).toEqual(["terra"]);
    });
    it("counts words sent without the form, or without mentions, as the speech", () => {
      const kit = townHallPromptKit(parseConfig({ kind: "gathering" }), ["a"]);
      expect(speakRequest().schema.safeParse(kit.plainAnswer!("speak", "Thank you all."))).toEqual({ success: true, data: { text: "Thank you all.", mentions: [] } });
      expect(kit.plainAnswer!("something else", "Thank you all.")).toBeUndefined();
    });

    it("records an empty answer as a silence, and a failed one as not coming through", async () => {
      const silent = await play({ config: { floor: "in-turn" }, agents: one(saying("   ")) });
      expect(of(silent.events, "utterance")[0]).toMatchObject({ silent: true, text: "" });
      const broken = { act: async () => ({ nonsense: true }) };
      const failed = await play({ config: { floor: "in-turn" }, agents: { haiku: broken, terra: broken, hydrogen: broken } });
      expect(of(failed.events, "utterance")[0]).toMatchObject({ failed: true });
      expect(of(failed.events, "utterance")[0]?.silent).toBeUndefined();
    });
    it("cuts only above the cut, at a full sentence, and records how long it was", async () => {
      const long = Array.from({ length: 40 }, (_, i) => `Sentence number ${i} has six words.`).join(" "); // 240 words
      const { events } = await play({ config: { floor: "in-turn", words: { asked: 100, cut: 150 } }, agents: one(saying(long)) });
      const u = of(events, "utterance")[0]!;
      expect(u.cut).toEqual({ words: 240 });
      expect(countWords(u.text)).toBeLessThanOrEqual(150);
      expect(u.text.endsWith(".")).toBe(true);
      const within = Array.from({ length: 20 }, () => "Six words in every sentence here.").join(" "); // 120 words: asked 100, not cut
      const kept = await play({ config: { floor: "in-turn", words: { asked: 100, cut: 150 } }, agents: one(saying(within)) });
      expect(of(kept.events, "utterance")[0]?.cut).toBeUndefined();
    });
    it("cuts one overlong sentence to its first words", () => {
      expect(cutAtSentence("one two three four five six", 3)).toBe("one two three…");
      expect(cutAtSentence("Short. And then a much longer second sentence.", 3)).toBe("Short.");
    });
  });

  describe("an aftermath (TH-KIND-2)", () => {
    it("gives each seat its own record, to that seat only, before anyone speaks", async () => {
      const { events } = await play({ config: AFTERMATH });
      const records = events.filter((e) => e.event.type === "linked_record");
      expect(records.map((e) => (e.event as { seat: string }).seat)).toEqual(["haiku", "terra", "hydrogen"]);
      for (const e of records) {
        const seat = (e.event as { seat: string }).seat;
        expect(SEATS.filter((s) => seatCanSee(e.audience, s.seatId)).map((s) => s.seatId)).toEqual([seat]);
        expect(e.audience.spectator).toBe(false);
      }
    });
    it("refuses a missing record or an order that isn't the seats", async () => {
      const missing = await play({ config: { ...AFTERMATH, match: { ...AFTERMATH.match, records: { haiku: "x" } } } });
      expect(missing.ending.kind === "aborted" && missing.ending.reason).toMatch(/no record of the match for terra, hydrogen/);
      const order = await play({ config: { floor: "in-turn", order: ["haiku", "haiku", "terra"] } });
      expect(order.ending.kind === "aborted" && order.ending.reason).toMatch(/every seat once/);
    });
  });

  describe("the prompts", () => {
    it("state the word limit truthfully, who hears it, the budget, and the kind", async () => {
      const kit = townHallPromptKit(parseConfig({ hostName: "The host" }), SEATS.map((s) => s.seatId));
      expect(kit.rules).toMatch(/Say at most 100 words each time you speak\. Answers far longer than that are cut off\./);
      expect(kit.rules).toMatch(/room for 3 turns of speech in all/); // one per seat, by default
      expect(townHallPromptKit(parseConfig({ budget: 7 }), SEATS.map((s) => s.seatId)).rules).toMatch(/room for 7 turns/);
      expect(kit.rules).toMatch(/a gathering, not a game/);
      const after = townHallPromptKit(parseConfig(AFTERMATH), SEATS.map((s) => s.seatId));
      expect(after.rules).toMatch(/aftermath of the Werewolf match you all just played/);
      expect(after.rules).toMatch(/at most 200 words/);
      expect(JSON.stringify(kit.answers)).toMatch(/heard by everyone present and the audience/);
    });
    it("word a silence, a failed answer and a cut each differently; never 'you' for another seat", async () => {
      const kit = townHallPromptKit(parseConfig({ floor: "in-turn" }), SEATS.map((s) => s.seatId));
      const env = (event: TownHallEvent): EventEnvelope => ({ id: "x", episodeId: "x", seq: 1, at: { round: 1, phase: "hall" }, audience: { seats: "all", spectator: true }, event });
      const names = seatNames([]);
      const base = { type: "utterance" as const, seat: "terra", requestId: "r", mentions: [] };
      expect(kit.describe(env({ ...base, text: "", silent: true }), "haiku", names)).toBe("terra says nothing.");
      expect(kit.describe(env({ ...base, text: "", failed: true }), "haiku", names)).toBe("terra: their answer didn't come through.");
      expect(kit.describe(env({ ...base, text: "Hi.", cut: { words: 400 } }), "haiku", names)).toBe('terra: "Hi." [cut off: it ran to 400 words]');
      expect(kit.describe(env({ ...base, text: "Hi." }), "terra", names)).toBe('terra (you): "Hi."');
    });
    it("show the linked record in full during play, and as one line in the later record (ADR 27)", async () => {
      const { events } = await play({ config: AFTERMATH });
      const kit = townHallPromptKit(parseConfig(AFTERMATH), SEATS.map((s) => s.seatId));
      const names = seatNames(events);
      const own = events.find((e) => e.event.type === "linked_record" && (e.event as { seat: string }).seat === "terra")!;
      expect(kit.describe(own, "terra", names)).toMatch(/You were the seer\./);
      const record = matchRecord(events, "terra", (e, self, n, context) => kit.describe(e, self, n, context)).flatMap((r) => r.lines);
      expect(record).toContain("You were given your record of match ww-1 here.");
      expect(record.join("\n")).not.toMatch(/You were the seer/);
      expect(record.join("\n")).not.toMatch(/You were a wolf/);
    });
  });

  it("lists every event type with who sees it after the episode (ADR 27): all public but each seat's own record", async () => {
    const AFTER_EPISODE: Record<string, "public" | "own"> = {
      episode_started: "public", phase_started: "public", episode_ended: "public",
      town_hall_opened: "public", linked_record: "own", host_spoke: "public", cue: "public",
      floor_granted: "public", floor_policy_changed: "public", utterance: "public", town_hall_closed: "public",
    };
    const host = scriptedHost([{ do: "say", text: "Hello." }, { do: "floor", seat: "terra" }, { do: "close" }]);
    const runs = [await play({ host }), await play({ config: { ...AFTERMATH, then: "moderated" }, host: scriptedHost([{ do: "close" }]) })];
    for (const e of runs.flatMap((r) => r.events)) {
      const expected = AFTER_EPISODE[e.event.type];
      expect(expected, `${e.event.type} is not in the list`).toBeDefined();
      if (expected === "public") expect(e.audience.seats, e.event.type).toBe("all");
      else expect(e.audience.seats).toEqual([(e.event as { seat: string }).seat]), expect(e.audience.opensAfterEpisode).toBeUndefined();
    }
  });

  it("golden: one gathering and one aftermath, as recorded", async () => {
    const host = scriptedHost([{ do: "say", text: "Welcome, all of you." }, { do: "floor", seat: "terra" }, { do: "floor", seat: "haiku" }, { do: "close" }]);
    const gathering = await play({ seed: "golden", episodeId: "golden-gathering", host, config: { hostName: "The host", bodies: { haiku: "red jasper" } } });
    const aftermath = await play({ seed: "golden", episodeId: "golden-aftermath", config: AFTERMATH });
    const log = [...matchLog(gathering.events, describeTownHallEvent), "", ...matchLog(aftermath.events, describeTownHallEvent)].join("\n");
    await expect(`${log}\n`).toMatchFileSnapshot("__snapshots__/golden.txt");
  });

  describe("listening seats (TH-LISTEN-1)", () => {
    it("defaults listening to empty and refuses an unknown listening seat or putting a listener in the speaking order", async () => {
      expect(parseConfig({}).listening).toEqual([]);
      const unknown = await play({ config: { floor: "in-turn", listening: ["nobody"] } });
      expect(unknown.ending.kind === "aborted" && unknown.ending.reason).toMatch(/listening seats must be present: unknown nobody/);
      const badOrder = await play({ config: { floor: "in-turn", listening: ["hydrogen"], order: ["haiku", "terra", "hydrogen"] } });
      expect(badOrder.ending.kind === "aborted" && badOrder.ending.reason).toMatch(/every speaking seat once/);
    });

    it("never puts a listening seat in the in-turn order, never asks it to speak, and budgets by speaking seats", async () => {
      const agents = {
        haiku: saying("First."),
        terra: saying("Second."),
        hydrogen: {
          act: async () => {
            throw new Error("listening seat must never be asked");
          },
        },
      };
      const { events, ending } = await play({ config: { ...AFTERMATH, listening: ["hydrogen"] }, agents });
      expect(ending.kind).toBe("closed");
      expect(of(events, "utterance").map((u) => u.seat)).toEqual(["haiku", "terra"]);
      expect(of(events, "town_hall_opened")[0]?.budget).toBe(2);
      expect(of(events, "town_hall_opened")[0]?.listening).toEqual(["hydrogen"]);
      expect(of(events, "town_hall_closed")).toEqual([{ type: "town_hall_closed", by: "turns" }]);

      // Going on moderated: two turns per speaking seat (4, not 6), and explicit order lists speaking seats only.
      const host = scriptedHost([{ do: "floor", seat: "terra" }, { do: "close" }]);
      const withMod = await play({ config: { ...AFTERMATH, listening: ["hydrogen"], order: ["terra", "haiku"], then: "moderated" }, agents, host });
      expect(of(withMod.events, "town_hall_opened")[0]?.budget).toBe(4);
      expect(of(withMod.events, "utterance").map((u) => u.seat)).toEqual(["terra", "haiku", "terra"]);
    });

    it("excludes listening seats from moderated host options and rejects giving them the floor", async () => {
      const seenOptions: (readonly string[])[] = [];
      let turn = 0;
      const host = {
        async decide(req: { options: readonly string[] }) {
          seenOptions.push(req.options);
          return turn++ === 0 ? { do: "floor", seat: "terra" } : { do: "close" };
        },
        takeCommand: () => undefined,
      };
      const { ending } = await play({ config: { listening: ["hydrogen"] }, host });
      expect(ending.kind).toBe("closed");
      expect(seenOptions).toEqual([["haiku", "terra"], ["haiku", "terra"]]);

      // Attempting to grant the floor to a listening seat is rejected by the module's schema.
      const invalidHost = scriptedHost([{ do: "floor", seat: "hydrogen" }]);
      const rejected = await play({ config: { listening: ["hydrogen"] }, host: invalidHost });
      expect(rejected.ending.kind).toBe("aborted");
      if (rejected.ending.kind === "aborted") expect(rejected.ending.reason).toMatch(/invalid next/);
    });

    it("tells the AIs in the opening line and rules that a listening seat is present and won't speak", async () => {
      const config = parseConfig({ ...AFTERMATH, listening: ["hydrogen"], bodies: { haiku: "red jasper", terra: "lapis" } });
      const kit = townHallPromptKit(config, SEATS.map((s) => s.seatId));
      expect(kit.rules).toContain("Everyone who is speaking speaks once, in turn");
      expect(kit.rules).toContain("Anyone listed as listening is present and hears everything, but does not speak and is never given the floor.");
      expect(kit.rules).toContain("room for 2 turns of speech in all");

      const { events } = await play({ config });
      const opened = events.find((e) => e.event.type === "town_hall_opened")!;
      const line = kit.describe(opened, "haiku", seatNames(events));
      expect(line).toBe(
        "Present, with The host: Claude Haiku (you), in an orb of red jasper; GPT Terra, in an orb of lapis; Gemini Hydrogen (listening, won't speak). The order of speaking: Claude Haiku, GPT Terra.",
      );
    });
  });
});
