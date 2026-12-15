import { matchRecord, seatNames } from "@ig/core/application";
import { seatCanSee, type Ending, type EpisodeEvent, type EventEnvelope } from "@ig/core/domain";
import { describe, expect, it } from "vitest";
import { parseConfig } from "../src/domain/config.ts";
import type { WerewolfEvent } from "../src/index.ts";
import { werewolfPromptKit } from "../src/prompt/index.ts";
import { ofType, play, SEAT_IDS } from "./harness.ts";

/**
 * What opens after the match (ADR 27, WW1-END-6). "public": everyone saw it during play; "opens": private during
 * play, open to every seat after; "closed": never seen by another seat. `satisfies` makes a new event type a
 * compile error until it is listed here, so opening it, or not, is a conscious choice.
 */
type Visibility = "public" | "opens" | "closed";
const AFTER_EPISODE = {
  // core
  episode_started: "public",
  phase_started: "public",
  reasoning: "closed",
  aside: "closed",
  direction_given: "closed",
  episode_ended: "public",
  // floor: bids are for the developers; the wolf meeting's turns open with it, the day's grants stay with the audience
  bid_placed: "closed",
  floor_granted: { "wolf-meeting": "opens", "day-discussion": "closed" },
  // A shared floor event (ADR 12) Werewolf never emits: no floor rule of its is switchable.
  floor_policy_changed: "public",
  // Werewolf
  role_assigned: "opens",
  wolf_pack: "opens",
  jester_plan: "opens",
  wolf_message: "opens",
  wolf_pick: "opens",
  wolf_choice: "opens",
  seer_check: "opens",
  seer_result: "opens",
  doctor_protect: "opens",
  kill_prevented: "opens",
  no_night_death: "public",
  death: "public",
  speech_form: "closed",
  utterance: "public",
  vote_revealed: "public",
  vote_result: "public",
  last_words: "public",
  confessional: "closed",
  roles_revealed: "public",
} as const satisfies Record<EpisodeEvent<WerewolfEvent>["type"], Visibility | Readonly<Record<string, Visibility>>>;

/** Shared events in the list that unguided scripted Werewolf matches never emit; the list still says what they would be. */
const NEVER_EMITTED = new Set(["floor_policy_changed", "direction_given"]);

function visibilityOf(e: EventEnvelope): Visibility {
  if (e.audience.seats === "all") return "public";
  return e.audience.opensAfterEpisode ? "opens" : "closed";
}

function expectedOf(e: EventEnvelope): Visibility | undefined {
  const rule = (AFTER_EPISODE as Record<string, Visibility | Record<string, Visibility>>)[e.event.type];
  if (rule === undefined || typeof rule === "string") return rule;
  const conversation = String((e.event as { conversationId?: string }).conversationId ?? "").split(":")[1] ?? "";
  return rule[conversation];
}

/** "you" as a word, outside quoted player text. */
const YOU = /\b(you|your|yours|yourself)\b/i;
const unquoted = (line: string) => line.replace(/"[^"]*"/g, '""');

const WITH_JESTER = { roleMix: { wolf: 2, seer: 1, doctor: 1, jester: 1, villager: 3 } };

describe("what opens after the match (ADR 27)", async () => {
  const matches: Awaited<ReturnType<typeof play>>[] = [];
  for (let i = 0; i < 30; i++) matches.push(await play({ seed: `open-${i}` }));
  for (let i = 0; i < 15; i++) matches.push(await play({ seed: `open-jester-${i}`, config: WITH_JESTER }));
  const kit = werewolfPromptKit(parseConfig(WITH_JESTER), SEAT_IDS);

  it("lists every event type with whether it opens, and each emission follows the list", () => {
    const seen = new Set<string>();
    for (const m of matches) {
      for (const e of m.events) {
        const expected = expectedOf(e);
        expect(expected, `${e.event.type} is not in the list`).toBeDefined();
        expect(visibilityOf(e), `${e.event.type} #${e.seq}`).toBe(expected);
        seen.add(e.event.type);
      }
    }
    // every listed type was played, so the list is checked against real emissions
    expect([...seen].sort()).toEqual(Object.keys(AFTER_EPISODE).filter((t) => !NEVER_EMITTED.has(t)).sort());
  });

  it("never calls a seat 'you' in an event it didn't see during play", () => {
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
        }
      }
    }
    expect(described).toBeGreaterThan(1000);
  });

  it("has no words for a closed event outside its audience: another seat's confessional, bid, speech form or aside", () => {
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

  it("gives every seat's record the wolf meeting, the role reveal and the ending", () => {
    for (const m of matches.slice(0, 15)) {
      const wolfTalk = ofType(m.events, "wolf_message").map((e) => e.event.text);
      for (const seat of SEAT_IDS) {
        const record = matchRecord(m.events, seat, kit.describe).flatMap((r) => r.lines).join("\n");
        for (const text of wolfTalk) expect(record).toContain(text);
        expect(record).toMatch(/Roles revealed: \S/);
        expect(record).toMatch(/The match is over\. The (village|wolves) wins?: /);
        expect(record).not.toContain("undefined");
      }
    }
  });

  it("words the role reveal and the ending for everyone alike", () => {
    const m = matches[0]!;
    const names = seatNames(m.events);
    const reveal = ofType(m.events, "roles_revealed")[0]!;
    const line = kit.describe(reveal, SEAT_IDS[0]!, names)!;
    expect(line).toMatch(/^Roles revealed: Akela was (a wolf|the seer|the doctor|a villager), Fenrir (a wolf|the seer|the doctor|a villager), /);
    for (const seat of SEAT_IDS) expect(kit.describe(reveal, seat, names)).toBe(line);
    const ended = m.events.find((e) => e.event.type === "episode_ended")!;
    expect(kit.describe(ended, SEAT_IDS[0]!, names)).toMatch(/^The match is over\. The (village wins|wolves win): /);
  });
});

describe("the result line", () => {
  const kit = werewolfPromptKit(parseConfig(WITH_JESTER), SEAT_IDS);
  const names = { name: (seat: string) => seat.charAt(0).toUpperCase() + seat.slice(1) };
  const outcome = (winningTeam: string, winningSeats: string[], reason: string): Ending => ({ kind: "outcome", outcome: { winningTeam, winningSeats, reason } });
  const line = (ending: Ending, seat: string) => kit.resultLine?.(ending, seat, names);

  it("says won or lost, which team won, why, and who", () => {
    const village = outcome("village", ["lupin", "ghost", "lobo"], "no wolves are alive");
    expect(line(village, "lupin")).toBe("You won. The village wins: no wolves are alive. Winners: Lupin, Ghost, Lobo.");
    expect(line(village, "akela")).toBe("You lost. The village wins: no wolves are alive. Winners: Lupin, Ghost, Lobo.");
    const wolves = outcome("wolves", ["akela", "fenrir"], "living wolves equal or outnumber the rest");
    expect(line(wolves, "fenrir")).toBe("You won. The wolves win: living wolves equal or outnumber the rest. Winners: Akela, Fenrir.");
    expect(line(wolves, "lupin")).toMatch(/^You lost\. The wolves win: /);
    const jester = outcome("jester", ["hati"], "the jester was exiled");
    expect(line(jester, "hati")).toBe("You won. The jester wins alone: the jester was exiled. Winners: Hati.");
    expect(line(jester, "akela")).toBe("You lost. The jester wins alone: the jester was exiled. Winners: Hati.");
  });

  it("says nobody won when the match was aborted or closed", () => {
    expect(line({ kind: "aborted", reason: "the safety limit was reached" }, "akela")).toBe("The match was aborted, so nobody won: the safety limit was reached.");
    expect(line({ kind: "closed", reason: "closed by the operator" }, "akela")).toBe("The match was closed, so nobody won: closed by the operator.");
  });

  it("agrees with every played match's winners", async () => {
    for (let i = 0; i < 10; i++) {
      const m = await play({ seed: `result-${i}`, config: i % 2 ? WITH_JESTER : {} });
      for (const seat of SEAT_IDS) {
        const won = m.outcome!.winningSeats.includes(seat);
        expect(line(m.ending, seat)).toMatch(won ? /^You won\. / : /^You lost\. /);
      }
    }
  });
});
