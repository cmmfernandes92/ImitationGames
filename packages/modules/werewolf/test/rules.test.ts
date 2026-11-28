import { describe, expect, it } from "vitest";
import { checkEnd, closing, initialState, isActive, nextPhase, type RoleId, type WerewolfState } from "../src/index.ts";
import { ofType, PINNED, play, SEATS } from "./harness.ts";

const ROLES: Record<string, RoleId> = {
  akela: "wolf",
  fenrir: "wolf",
  lupin: "seer",
  "white-fang": "villager",
  ghost: "villager",
  skoll: "villager",
  hati: "villager",
  lobo: "villager",
};

function stateWith(dead: string[], extra: Partial<WerewolfState> = {}): WerewolfState {
  const base = initialState(SEATS);
  return {
    ...base,
    roles: ROLES,
    alive: Object.fromEntries(base.seatOrder.map((s) => [s, !dead.includes(s)])),
    ...extra,
  };
}

describe("ending check", () => {
  it("[WW1-END-1] the village wins when no wolves are alive; dead villagers win too", () => {
    const ending = checkEnd(stateWith(["akela", "fenrir", "ghost"]));
    expect(ending).toEqual({
      kind: "outcome",
      outcome: {
        winningTeam: "village",
        winningSeats: ["lupin", "white-fang", "ghost", "skoll", "hati", "lobo"],
        reason: "no wolves are alive",
      },
    });
  });

  it("[WW1-END-2] the wolves win at parity: living wolves equal or outnumber the rest", () => {
    expect(checkEnd(stateWith(["lupin", "white-fang", "ghost", "skoll"]))).toMatchObject({
      outcome: { winningTeam: "wolves", winningSeats: ["akela", "fenrir"] },
    });
    expect(checkEnd(stateWith(["akela", "lupin", "white-fang", "ghost", "skoll", "hati"]))).toMatchObject({
      outcome: { winningTeam: "wolves", winningSeats: ["akela", "fenrir"] },
    });
  });

  it("[WW1-END-2] the match goes on while the wolves are outnumbered", () => {
    expect(checkEnd(stateWith([]))).toBeNull();
    expect(checkEnd(stateWith(["lupin", "white-fang", "ghost"]))).toBeNull();
  });

  it("doesn't decide anything before every role is dealt", () => {
    expect(checkEnd(initialState(SEATS))).toBeNull();
  });

  it("[WW1-END-4] reveals the team on every death, never the role, and every role at the end", async () => {
    expect(closing(stateWith([]))).toEqual([
      { event: { type: "roles_revealed", roles: ROLES }, audience: { seats: "all", spectator: true } },
    ]);
    const { events } = await play({ config: PINNED });
    const deaths = ofType(events, "death");
    expect(deaths.length).toBeGreaterThan(0);
    for (const death of deaths) {
      expect(Object.keys(death.event).sort()).toEqual(["cause", "seat", "team", "type"]);
      expect(death.event.team).toBe(ROLES[death.event.seat] === "wolf" ? "wolves" : "village");
      expect(death.audience).toEqual({ seats: "all", spectator: true });
    }
    const reveal = ofType(events, "roles_revealed");
    expect(reveal).toHaveLength(1);
    expect(events.at(-2)?.event.type).toBe("roles_revealed");
  });
});

describe("flow", () => {
  const at = (round: number, phase: string, exiled: string | null = null) =>
    nextPhase({ ...stateWith([]), position: { round, phase }, exiledThisRound: exiled });

  it("[WW1-FLOW-1] starts at night and runs night, dawn, discussion, vote", () => {
    expect(nextPhase(initialState(SEATS))).toEqual({ round: 1, phase: "night" });
    expect(at(1, "night")).toEqual({ round: 1, phase: "dawn" });
    expect(at(1, "dawn")).toEqual({ round: 1, phase: "day-discussion" });
    expect(at(1, "day-discussion")).toEqual({ round: 1, phase: "vote" });
  });

  it("[WW1-FLOW-1] has last words only after an exile", () => {
    expect(at(2, "vote", "ghost")).toEqual({ round: 2, phase: "last-words" });
    expect(at(2, "last-words", "ghost")).toEqual({ round: 3, phase: "night" });
    expect(at(2, "vote", null)).toEqual({ round: 3, phase: "night" });
  });

  it("the dead never act, except the exiled seat's last words", () => {
    const lastWords = { position: { round: 1, phase: "last-words" }, exiledThisRound: "ghost" };
    expect(isActive(stateWith([]), "ghost")).toBe(true);
    expect(isActive(stateWith(["ghost"]), "ghost")).toBe(false);
    expect(isActive(stateWith(["ghost", "hati"], lastWords), "ghost")).toBe(true);
    expect(isActive(stateWith(["ghost", "hati"], lastWords), "hati")).toBe(false);
  });
});
