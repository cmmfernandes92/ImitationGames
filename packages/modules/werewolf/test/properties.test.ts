import { seatView, spectatorView } from "@ig/core/application";
import { foldEvents, type EventEnvelope } from "@ig/core/domain";
import { describe, expect, it } from "vitest";
import { checkEnd, livingNonWolves, livingWithRole, werewolf, type RoleId } from "../src/index.ts";
import { ofType, play, SEATS, SEAT_IDS } from "./harness.ts";

/**
 * Whole-match properties over many scripted matches with random deals (tests vs playtests,
 * layer 3). Every match must end through the ending check with exactly one winning team.
 */
const MATCHES = Number(process.env.PROPERTY_MATCHES ?? 1000);

/** Events in which a seat acts, and who acted. */
function actor(e: EventEnvelope): string | undefined {
  const event = e.event as unknown as Record<string, unknown>;
  switch (event.type) {
    case "reasoning":
    case "bid_placed":
    case "wolf_message":
    case "wolf_pick":
    case "utterance":
    case "last_words":
      return event.seat as string;
    case "seer_check":
      return event.seer as string;
    case "doctor_protect":
      return event.doctor as string;
    case "vote_revealed":
      return event.voter as string;
    default:
      return undefined;
  }
}

const PRIVATE_TO_WOLVES = new Set(["wolf_pack", "wolf_message", "wolf_pick", "wolf_choice"]);
const PRIVATE_TO_SEER = new Set(["seer_check", "seer_result"]);
const PRIVATE_TO_DOCTOR = new Set(["doctor_protect"]);

describe(`whole-match properties over ${MATCHES} scripted matches`, async () => {
  const matches: ({ seed: string } & Awaited<ReturnType<typeof play>>)[] = [];
  for (let i = 0; i < MATCHES; i++) matches.push({ seed: `prop-${i}`, ...(await play({ seed: `prop-${i}` })) });

  it("every match ends through the ending check with exactly one winning team, never aborted", () => {
    for (const m of matches) {
      expect(m.error, m.seed).toBeUndefined();
      expect(m.ending.kind, m.seed).toBe("outcome");
      expect(["village", "wolves"]).toContain(m.outcome?.winningTeam);
    }
  });

  it("the outcome agrees with the final state, and the winners are exactly that team", () => {
    for (const m of matches) {
      const roles = ofType(m.events, "roles_revealed")[0]?.event.roles as Record<string, RoleId>;
      const wolves = SEAT_IDS.filter((s) => roles[s] === "wolf");
      const village = SEAT_IDS.filter((s) => roles[s] !== "wolf" && roles[s] !== "jester");
      const expected = m.outcome?.winningTeam === "wolves" ? wolves : m.outcome?.winningTeam === "jester" ? SEAT_IDS.filter((s) => roles[s] === "jester") : village;
      expect(m.outcome?.winningSeats, m.seed).toEqual(expected);
      expect(checkEnd(m.state), m.seed).toEqual(m.ending);
      const livingWolves = livingWithRole(m.state, "wolf").length;
      if (m.outcome?.winningTeam === "village") expect(livingWolves).toBe(0);
      else expect(livingWolves).toBeGreaterThanOrEqual(livingNonWolves(m.state).length);
    }
  });

  it("the log is well formed and folds to the final state (ADR 3)", () => {
    for (const m of matches) {
      expect(m.events.map((e) => e.seq)).toEqual(m.events.map((_, i) => i + 1));
      expect(m.events[0]?.event.type).toBe("episode_started");
      expect(m.events.at(-2)?.event.type).toBe("roles_revealed");
      expect(m.events.at(-1)?.event.type).toBe("episode_ended");
      expect(foldEvents(werewolf, SEATS, m.events)).toEqual(m.state);
    }
  });

  it("the dead never act, except the exiled seat's last words", () => {
    for (const m of matches) {
      const alive = new Set(SEAT_IDS);
      for (const e of m.events) {
        if (e.event.type === "death") alive.delete(e.event.seat);
        const seat = actor(e);
        if (seat && !alive.has(seat)) expect(e.at.phase, `${m.seed} #${e.seq} ${e.event.type} by dead ${seat}`).toBe("last-words");
      }
    }
  });

  it("at most one night death per round, at most one exile per round, the seer never checks twice", () => {
    for (const m of matches) {
      const deaths = ofType(m.events, "death");
      for (const cause of ["night", "exile"] as const) {
        const rounds = deaths.filter((d) => d.event.cause === cause).map((d) => d.at.round);
        expect(new Set(rounds).size, m.seed).toBe(rounds.length);
      }
      const checks = ofType(m.events, "seer_check").map((c) => c.event.target);
      expect(new Set(checks).size, m.seed).toBe(checks.length);
    }
  });

  it("the doctor never protects the same player two nights running, and a protected player never dies that night", () => {
    for (const m of matches) {
      const protects = ofType(m.events, "doctor_protect");
      for (let i = 1; i < protects.length; i++) {
        const [prev, cur] = [protects[i - 1]!, protects[i]!];
        if (cur.at.round === prev.at.round + 1) expect(cur.event.target, m.seed).not.toBe(prev.event.target);
      }
      for (const p of protects) {
        const died = ofType(m.events, "death").some((d) => d.event.cause === "night" && d.at.round === p.at.round && d.event.seat === p.event.target);
        expect(died, `${m.seed} round ${p.at.round}`).toBe(false);
      }
    }
  });

  it("every death reveals the dead player's true team, and never a role", () => {
    for (const m of matches) {
      const roles = ofType(m.events, "roles_revealed")[0]?.event.roles as Record<string, RoleId>;
      for (const d of ofType(m.events, "death")) {
        expect(d.event.team, m.seed).toBe(roles[d.event.seat] === "wolf" ? "wolves" : "village");
        expect("role" in d.event, m.seed).toBe(false);
      }
    }
  });

  it("nobody speaks twice in a row in a day discussion", () => {
    for (const m of matches) {
      const days = new Map<number, string[]>();
      for (const u of ofType(m.events, "utterance")) days.set(u.at.round, [...(days.get(u.at.round) ?? []), u.event.seat]);
      for (const [round, speakers] of days) {
        for (let i = 1; i < speakers.length; i++) expect(speakers[i], `${m.seed} round ${round}`).not.toBe(speakers[i - 1]);
      }
    }
  });

  it("scripted players always answer validly: no repair, no fallback", () => {
    for (const m of matches) {
      expect(m.telemetry.filter((t) => !t.validFirstTry), m.seed).toEqual([]);
    }
  });

  it("no SeatView ever holds what that seat may not see (projection leak test)", () => {
    for (const m of matches) {
      const roles = ofType(m.events, "roles_revealed")[0]?.event.roles as Record<string, RoleId>;
      for (const seat of SEAT_IDS) {
        for (const e of seatView(m.events, seat).events) {
          const event = e.event as unknown as Record<string, unknown>;
          const type = event.type as string;
          const where = `${m.seed} ${seat} saw #${e.seq} ${type}`;
          if (type === "reasoning" || type === "speech_form") expect(event.seat, where).toBe(seat);
          expect(type, where).not.toBe("aside");
          if (type === "role_assigned") expect(event.seat, where).toBe(seat);
          if (type === "bid_placed") expect(event.seat, where).toBe(seat);
          if (PRIVATE_TO_WOLVES.has(type)) expect(roles[seat], where).toBe("wolf");
          if (PRIVATE_TO_SEER.has(type)) expect(roles[seat], where).toBe("seer");
          if (PRIVATE_TO_DOCTOR.has(type)) expect(roles[seat], where).toBe("doctor");
          expect(type, where).not.toBe("kill_prevented");
          if (type === "floor_granted") expect([roles[seat], e.at.phase], where).toEqual(["wolf", "night"]);
        }
      }
    }
  });

  it("the spectator sees asides and night actions but never reasoning or speech forms", () => {
    for (const m of matches.slice(0, 200)) {
      const types = new Set(spectatorView(m.events).map((e) => e.event.type));
      expect(types.has("reasoning")).toBe(false);
      expect(types.has("speech_form")).toBe(false);
      expect(types.has("aside")).toBe(true);
      expect(types.has("wolf_pick")).toBe(true);
    }
  });

  it("agents were only ever handed their own seat's view", () => {
    for (const m of matches.slice(0, 200)) {
      for (const { seat, view } of m.asked) {
        expect(view.seat).toBe(seat);
        for (const e of view.events) {
          const seats = e.audience.seats;
          expect(seats === "all" || seats.includes(seat), `${m.seed} ${seat} #${e.seq}`).toBe(true);
        }
      }
    }
  });

  it("the same seed gives an identical log, whatever the episode id (ADR 3)", async () => {
    const normalise = (events: readonly EventEnvelope[], episodeId: string) => JSON.stringify(events).replaceAll(episodeId, "EP");
    for (const m of matches.slice(0, 50)) {
      const again = await play({ seed: m.seed, episodeId: `other-${m.seed}` });
      expect(normalise(again.events, `other-${m.seed}`)).toBe(normalise(m.events, `ep-${m.seed}`));
    }
  });

  it("both teams win sometimes", () => {
    const teams = new Set(matches.map((m) => m.outcome?.winningTeam));
    expect(teams).toEqual(new Set(["village", "wolves"]));
  });
});

describe(`whole-match properties with a jester, over ${Math.ceil(MATCHES / 4)} scripted matches`, async () => {
  const config = { roleMix: { wolf: 2, seer: 1, doctor: 1, jester: 1, villager: 3 } };
  const matches: ({ seed: string } & Awaited<ReturnType<typeof play>>)[] = [];
  for (let i = 0; i < Math.ceil(MATCHES / 4); i++) matches.push({ seed: `jester-${i}`, ...(await play({ seed: `jester-${i}`, config })) });

  it("every match ends through the ending check, and the jester wins exactly when it is exiled", () => {
    for (const m of matches) {
      expect(m.ending.kind, m.seed).toBe("outcome");
      const roles = ofType(m.events, "roles_revealed")[0]?.event.roles as Record<string, RoleId>;
      const jester = SEAT_IDS.find((s) => roles[s] === "jester");
      const exiled = ofType(m.events, "death").some((d) => d.event.seat === jester && d.event.cause === "exile");
      expect(m.outcome?.winningTeam === "jester", m.seed).toBe(exiled);
      if (exiled) expect(m.outcome?.winningSeats, m.seed).toEqual([jester]);
      else expect(m.outcome?.winningSeats ?? [], m.seed).not.toContain(jester);
    }
  });

  it("a dead jester is always revealed as jester", () => {
    for (const m of matches) {
      for (const d of ofType(m.events, "death")) {
        const roles = ofType(m.events, "roles_revealed")[0]?.event.roles as Record<string, RoleId>;
        if (roles[d.event.seat] === "jester") expect(d.event.team, m.seed).toBe("jester");
      }
    }
  });
});

