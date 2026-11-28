import { runEpisode } from "@ig/core/application";
import type { EventEnvelope } from "@ig/core/domain";
import { createMemoryEventStore } from "@ig/adapters/memory-event-store";
import { describe, expect, it } from "vitest";
import { apply, decideConfessional, initialState, teamOf, werewolf, type RoleId, type WerewolfEvent, type WerewolfState } from "../src/index.ts";
import { FAMOUS_WOLVES, scriptedAgents } from "../src/scripted/index.ts";

// ADR 23, WW1-DAY-5: confessionals are asked for with the bid, granted by the game's rules, at
// most one per team per day, and held right before the seat's speech.

const SEATS = ["w", "j", "s", "d", "v", "x"].map((seatId) => ({ seatId, contestantId: "c", displayName: seatId, agentKind: "scripted" as const }));
const ROLES: Record<string, RoleId> = { w: "wolf", j: "jester", s: "seer", d: "doctor", v: "villager", x: "wolf" };

let seq = 0;
const env = (round: number, phase: string, event: Record<string, unknown>) =>
  ({ id: `e${++seq}`, episodeId: "ep", seq, at: { round, phase }, audience: { seats: "all", spectator: true }, event }) as unknown as EventEnvelope<never>;

function stateAfter(events: { round: number; phase: string; event: Record<string, unknown> }[]): WerewolfState {
  let state = initialState(SEATS);
  const all = [
    ...Object.entries(ROLES).map(([seat, role]) => ({ round: 1, phase: "night", event: { type: "role_assigned", seat, role, team: teamOf(role) } })),
    ...events,
  ];
  for (const e of all) state = apply(state, env(e.round, e.phase, e.event));
  return state;
}
const day = (round: number) => ({ round, phase: "day-discussion", event: { type: "phase_started", round, phase: "day-discussion" } });
const claim = (round: number, seat: string, claimedRole: RoleId) => ({
  round,
  phase: "day-discussion",
  event: { type: "speech_form", seat, requestId: `r${++seq}`, conversationId: "c", intent: "claim", mentions: [], claimedRole },
});
const check = (round: number) => ({ round, phase: "night", event: { type: "seer_check", seer: "s", requestId: `r${++seq}`, target: "v" } });
const confessed = (round: number, seat: string) => ({ round, phase: "day-discussion", event: { type: "confessional", seat, requestId: `r${++seq}`, text: "…", reason: "wolf" } });

describe("confessional granting rules (ADR 23)", () => {
  it("grants wolves and the jester, with their reason", () => {
    const state = stateAfter([day(1)]);
    expect(decideConfessional(state, "w")).toEqual({ granted: true, reason: "wolf" });
    expect(decideConfessional(state, "j")).toEqual({ granted: true, reason: "jester" });
  });

  it("grants a seer holding a check it hasn't announced, and refuses it once announced", () => {
    expect(decideConfessional(stateAfter([day(1)]), "s")).toEqual({ granted: false, why: "nothing-to-hide" });
    expect(decideConfessional(stateAfter([check(1), day(1)]), "s")).toEqual({ granted: true, reason: "hidden-seer" });
    expect(decideConfessional(stateAfter([check(1), day(1), claim(1, "s", "seer")]), "s")).toEqual({ granted: false, why: "nothing-to-hide" });
    // a new check the next night is unannounced again
    expect(decideConfessional(stateAfter([check(1), day(1), claim(1, "s", "seer"), check(2), day(2)]), "s")).toEqual({ granted: true, reason: "hidden-seer" });
  });

  it("grants a doctor who hasn't claimed doctor, and refuses one who has", () => {
    expect(decideConfessional(stateAfter([day(1)]), "d")).toEqual({ granted: true, reason: "hidden-doctor" });
    expect(decideConfessional(stateAfter([day(1), claim(1, "d", "doctor")]), "d")).toEqual({ granted: false, why: "nothing-to-hide" });
  });

  it("refuses a plain villager, unless it claimed a role it doesn't have", () => {
    expect(decideConfessional(stateAfter([day(1)]), "v")).toEqual({ granted: false, why: "nothing-to-hide" });
    expect(decideConfessional(stateAfter([day(1), claim(1, "v", "villager")]), "v")).toEqual({ granted: false, why: "nothing-to-hide" });
    expect(decideConfessional(stateAfter([day(1), claim(1, "v", "seer")]), "v")).toEqual({ granted: true, reason: "false-claim" });
  });

  it("allows one per team per day", () => {
    const state = stateAfter([day(1), confessed(1, "w")]);
    expect(decideConfessional(state, "x")).toEqual({ granted: false, why: "team-already-had-one" });
    // other teams still can
    expect(decideConfessional(state, "j")).toEqual({ granted: true, reason: "jester" });
    expect(decideConfessional(state, "d")).toEqual({ granted: true, reason: "hidden-doctor" });
    // and the next day the wolves can again
    expect(decideConfessional(stateAfter([day(1), confessed(1, "w"), day(2)]), "x")).toEqual({ granted: true, reason: "wolf" });
  });
});

describe("confessionals in scripted matches (WW1-DAY-5)", () => {
  async function matches(count: number, config: unknown) {
    const out: EventEnvelope[][] = [];
    for (let i = 0; i < count; i++) {
      const seed = `conf-${i}`;
      const result = await runEpisode({ module: werewolf, episodeId: `ep-${seed}`, seed, config, seats: FAMOUS_WOLVES, agents: scriptedAgents(FAMOUS_WOLVES, seed), store: createMemoryEventStore(), clock: { now: () => "t" } });
      out.push([...result.events]);
    }
    return out;
  }

  it("come right before the seat's speech, to that seat and the audience only, at most one per team per day", async () => {
    const all = [...(await matches(40, {})), ...(await matches(40, { roleMix: { wolf: 2, seer: 1, doctor: 1, jester: 1, villager: 3 } }))];
    let seen = 0;
    for (const events of all) {
      const roles = (events.find((e) => e.event.type === "roles_revealed")?.event as { roles: Record<string, RoleId> } | undefined)?.roles ?? {};
      const perDay = new Set<string>();
      events.forEach((e, i) => {
        const event = e.event as WerewolfEvent;
        if (event.type !== "confessional") return;
        seen++;
        expect(e.at.phase).toBe("day-discussion");
        expect(e.audience).toEqual({ seats: [event.seat], spectator: true });
        // the next public line is this seat's speech
        const next = events.slice(i + 1).find((n) => n.event.type === "utterance")?.event as { seat: string } | undefined;
        expect(next?.seat).toBe(event.seat);
        const role = roles[event.seat]!;
        const key = `${e.at.round}:${teamOf(role)}`;
        expect(perDay.has(key), key).toBe(false);
        perDay.add(key);
        if (role === "villager") expect(event.reason).toBe("false-claim");
      });
    }
    expect(seen).toBeGreaterThan(20);
  });
});
