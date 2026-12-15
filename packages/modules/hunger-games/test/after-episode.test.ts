import { matchRecord, seatNames } from "@ig/core/application";
import { seatCanSee, type Ending, type EpisodeEvent, type EventEnvelope } from "@ig/core/domain";
import { describe, expect, it } from "vitest";
import { parseConfig, type HungerGamesEvent } from "../src/index.ts";
import { hungerGamesPromptKit } from "../src/prompt/index.ts";
import { ofType, play, SEAT_IDS } from "./harness.ts";

/**
 * What opens after the match (ADR 27, HG1-END-4). "public": everyone saw it during play; "opens": private during
 * play, open to every tribute after; "closed": never seen by another tribute. `satisfies` makes a new event type a
 * compile error until it is listed here, so opening it, or not, is a conscious choice.
 */
type Visibility = "public" | "opens" | "closed";
const AFTER_EPISODE = {
  // core
  episode_started: "public",
  phase_started: "public",
  reasoning: "closed",
  direction_given: "closed",
  aside: "closed",
  episode_ended: "public",
  // floor: conversations take turns in the open; the Hunger Games has no bids
  bid_placed: "closed",
  floor_granted: "opens",
  // A shared floor event (ADR 12) the Hunger Games never emits: no floor rule of its is switchable.
  floor_policy_changed: "public",
  // setup: where a tribute started opens; what the stocks and piles hold never does
  arena_opened: "closed",
  placed: "opens",
  stock_seeded: "closed",
  pile_added: "closed",
  // morning
  cornucopia_restocked: "closed",
  feast_held: "public",
  sponsor_food: "public",
  parachute_opened: "opens",
  sighting: "opens",
  // talk
  no_conversations: "public",
  conversation: "opens",
  revealed: "opens",
  speech: "opens",
  whisper: "opens",
  // the private state briefings never open
  talk_briefing: "closed",
  orders_briefing: "closed",
  loot_briefing: "closed",
  // orders and resolution: every move and what it did opens
  orders_submitted: "opens",
  item_used: "opens",
  trap_set: "opens",
  spyglass_used: "opens",
  item_given: "opens",
  gift_failed: "opens",
  item_dropped: "opens",
  moved: "opens",
  trap_sprung: "opens",
  trap_triggered: "opens",
  strike: "opens",
  struck: "opens",
  died: "opens",
  death_cause: "closed",
  pod_taken: "opens",
  pod_used: "opens",
  pod_declined: "opens",
  items_dropped: "closed",
  pile_fell: "opens",
  drew: "opens",
  scavenged_nothing: "opens",
  healed: "opens",
  // night: the Gamemaker's counts, strengths and notes never open
  camp_count: "closed",
  hunger: "opens",
  damaged: "opens",
  hexes_closed: "public",
  sector_closed: "public",
  feast_announced: "public",
  muttations_stir: "public",
  muttations_attack: "closed",
  muttations_leave: "public",
  gamemaker_note: "closed",
  night_sky: "public",
  // the end
  revived: "public",
  game_over: "public",
} as const satisfies Record<EpisodeEvent<HungerGamesEvent>["type"], Visibility>;

/**
 * Listed types the scripted matches below may not play: the Hunger Games has no bids, scripted killers seldom take
 * spoils they use at once, and failed gifts, declined spoils and the tie rule are rare. Whatever is played is checked.
 */
const RARE = new Set(["bid_placed", "pod_used", "gift_failed", "pod_declined", "revived", "floor_policy_changed", "direction_given"]);

function visibilityOf(e: EventEnvelope): Visibility {
  if (e.audience.seats === "all") return "public";
  return e.audience.opensAfterEpisode ? "opens" : "closed";
}

/** "you" as a word, outside quoted tribute speech. */
const YOU = /\b(you|your|yours|yourself)\b/i;
const unquoted = (line: string) => line.replace(/"[^"]*"/g, '""');
const COMPASS = /\b(north|south|east|west|northeast|northwest|southeast|southwest)\b/i;

describe("what opens after the match (ADR 27)", async () => {
  const config = parseConfig({});
  const kit = hungerGamesPromptKit(config);
  const matches: Awaited<ReturnType<typeof play>>[] = [];
  for (let i = 0; i < 40; i++) matches.push(await play({ seed: `open-${i}` }));

  it("lists every event type with whether it opens, and each emission follows the list", () => {
    const seen = new Set<string>();
    for (const m of matches) {
      for (const e of m.events) {
        const expected = (AFTER_EPISODE as Record<string, Visibility>)[e.event.type];
        expect(expected, `${e.event.type} is not in the list`).toBeDefined();
        expect(visibilityOf(e), `${e.event.type} #${e.seq}`).toBe(expected);
        seen.add(e.event.type);
      }
    }
    // every listed type but the rare ones was played, so the list is checked against real emissions
    expect(Object.keys(AFTER_EPISODE).filter((type) => !RARE.has(type) && !seen.has(type))).toEqual([]);
  });

  it("never calls a tribute 'you', nor names a compass point, in an event it didn't see during play", () => {
    let described = 0;
    for (const m of matches) {
      const names = seatNames(m.events);
      for (const e of m.events) {
        for (const seat of SEAT_IDS) {
          if (seatCanSee(e.audience, seat)) continue;
          const line = kit.describe(e, seat, names);
          if (line === undefined) continue;
          described++;
          expect(unquoted(line), `${e.event.type} for ${seat}: ${line}`).not.toMatch(YOU);
          expect(unquoted(line), `${e.event.type} for ${seat}: ${line}`).not.toMatch(COMPASS);
        }
      }
    }
    expect(described).toBeGreaterThan(1000);
  });

  it("has no words for a closed event outside its audience: briefings, asides, hidden stocks, the Gamemaker's notes", () => {
    let checked = 0;
    for (const m of matches) {
      const names = seatNames(m.events);
      for (const e of m.events) {
        if (visibilityOf(e) !== "closed") continue;
        for (const seat of SEAT_IDS) {
          if (seatCanSee(e.audience, seat)) continue;
          checked++;
          expect(kit.describe(e, seat, names), `${e.event.type} for ${seat}`).toBeUndefined();
        }
      }
    }
    expect(checked).toBeGreaterThan(1000);
  });

  it("gives every tribute's record the others' orders and the ending", () => {
    for (const m of matches.slice(0, 10)) {
      const names = seatNames(m.events);
      const over = ofType(m.events, "game_over")[0]!;
      for (const seat of SEAT_IDS) {
        const record = matchRecord(m.events, seat, kit.describe).flatMap((r) => r.lines).join("\n");
        for (const other of SEAT_IDS.filter((s) => s !== seat)) expect(record).toContain(`${names.name(other)}'s orders: `);
        expect(record).toContain(`The game is over: ${over.event.reason.replace(/\.$/, "")}.`);
        expect(record).not.toContain("..");
        expect(record).not.toContain("undefined");
        expect(record, "no briefing is ever written out").not.toContain("briefing");
      }
    }
  });
});

describe("the result line", () => {
  const kit = hungerGamesPromptKit(parseConfig({}));
  const names = { name: (seat: string) => `Tribute ${seat}` };
  const outcome = (ending: string, winner: string): Ending => ({ kind: "outcome", outcome: { ending, winner, reason: "why" } });
  const line = (ending: Ending, seat: string) => kit.resultLine?.(ending, seat, names);

  it("says won or lost, and who the victor is, for the last tribute alive", () => {
    expect(line(outcome("last alive", "a"), "a")).toBe("You won: you were the last tribute alive, the victor.");
    expect(line(outcome("last alive", "a"), "b")).toBe("You lost: Tribute a was the last tribute alive, the victor.");
  });

  it("says won or lost, and who the victor is, for the tie rule", () => {
    expect(line(outcome("tie rule", "a"), "a")).toBe("You won: everyone left died at the same time, and the tie rule made you the victor.");
    expect(line(outcome("tie rule", "a"), "b")).toBe("You lost: everyone left died at the same time, and the tie rule made Tribute a the victor.");
  });

  it("says nobody won when the match was aborted (the day cap) or closed", () => {
    expect(line({ kind: "aborted", reason: "Day cap reached at day 30" }, "a")).toBe("The match was aborted, so nobody won: Day cap reached at day 30.");
    expect(line({ kind: "closed", reason: "closed by the operator" }, "a")).toBe("The match was closed, so nobody won: closed by the operator.");
  });

  it("agrees with every played match's victor", async () => {
    for (let i = 0; i < 5; i++) {
      const m = await play({ seed: `result-${i}` });
      for (const seat of SEAT_IDS) expect(line(m.ending, seat)).toMatch(seat === m.outcome?.winner ? /^You won: / : /^You lost: /);
    }
  });
});
