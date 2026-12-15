import { describe, expect, it } from "vitest";
import { isVisibleTo, matchLog, seatView, spectatorView } from "../src/application/index.ts";
import {
  everyone,
  onlySeats,
  privateTo,
  spectatorOnly,
  type Audience,
  type EventEnvelope,
} from "../src/domain/index.ts";

let seq = 0;
const env = (type: string, audience: Audience, extra: Record<string, unknown> = {}): EventEnvelope => ({
  id: `e:${++seq}`,
  episodeId: "e",
  seq,
  at: { round: 1, phase: "p" },
  audience,
  event: { type, ...extra },
});

const log = [
  env("public", everyone),
  env("reasoning", privateTo("a"), { seat: "a", text: "secret plan", requestId: "r1" }),
  env("aside", spectatorOnly, { seat: "a", text: "to the audience", requestId: "r1" }),
  env("pack", onlySeats(["a", "b"], { spectator: true })),
  env("pack-hidden", onlySeats(["a", "b"], { spectator: false })),
];

describe("projections (ADR 5)", () => {
  it("SeatView holds exactly the events whose audience includes the seat", () => {
    expect(seatView(log, "a").events.map((e) => e.event.type)).toEqual(["public", "reasoning", "pack", "pack-hidden"]);
    expect(seatView(log, "b").events.map((e) => e.event.type)).toEqual(["public", "pack", "pack-hidden"]);
    expect(seatView(log, "c").events.map((e) => e.event.type)).toEqual(["public"]);
  });

  it("no seat ever sees another seat's reasoning or any aside (ADR 7, ADR 8)", () => {
    for (const seat of ["b", "c"]) {
      const types = seatView(log, seat).events.map((e) => e.event.type);
      expect(types).not.toContain("reasoning");
      expect(types).not.toContain("aside");
    }
    expect(seatView(log, "a").events.map((e) => e.event.type)).not.toContain("aside");
  });

  it("SpectatorView never contains reasoning", () => {
    const types = spectatorView(log).map((e) => e.event.type);
    expect(types).toEqual(["public", "aside", "pack"]);
  });

  it("isVisibleTo agrees with the projections", () => {
    for (const envelope of log) {
      expect(isVisibleTo(envelope, { kind: "spectator" })).toBe(spectatorView(log).includes(envelope));
      expect(isVisibleTo(envelope, { kind: "seat", seat: "b" })).toBe(seatView(log, "b").events.includes(envelope));
    }
  });

  it("MatchLog writes every event, falling back to the core's wording", () => {
    const withDirection = [...log, env("direction_given", onlySeats(["a"], { spectator: true }), { seat: "a", text: "Stay calm." })];
    const lines = matchLog(withDirection, (e) => (e.event.type === "public" ? "custom line" : undefined));
    expect(lines[0]).toBe("  custom line");
    expect(lines.some((l) => l.includes("(a thinks) secret plan"))).toBe(true);
    expect(lines.some((l) => l.includes("(a, to the audience) to the audience"))).toBe(true);
    expect(lines.some((l) => l.includes('(a\'s puppetmaster) "Stay calm."'))).toBe(true);
  });
});
