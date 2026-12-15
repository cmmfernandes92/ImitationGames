import { describe, expect, it } from "vitest";
import type { Seat } from "@ig/core/domain";
import { CAST, castSeats } from "../src/cast/cast.ts";
import { LOOKS } from "../src/cast/looks.ts";
import { CONTESTANT_VOICES, NARRATOR_VOICE, castVoices, seatVoices } from "../src/cast/voices.ts";
import type { Line } from "../src/director/beat.ts";

const seat = (seatId: string, contestantId: string): Seat => ({ seatId, contestantId, displayName: seatId, agentKind: "ai" }) as unknown as Seat;
const line = (kind: Line["kind"], seatId?: string): Line => ({ kind, text: "Words.", ...(seatId ? { seat: seatId } : {}) }) as unknown as Line;

describe("cast voices", () => {
  it("gives a contestant in one seat its own voice", () => {
    const voices = seatVoices([seat("claudeopus", "opus"), seat("gptsol", "sol")]);
    expect(voices.get("claudeopus")).toBe(CONTESTANT_VOICES.opus);
    expect(voices.get("gptsol")).toBe(CONTESTANT_VOICES.sol);
  });

  it("gives every seat of a repeated contestant, and a contestant without a voice, a voice by seat, all different", () => {
    const seats = [seat("claudehaiku1", "haiku"), seat("claudehaiku2", "haiku"), seat("claudeopus", "opus"), seat("claudehaiku3", "haiku")];
    const voices = seatVoices(seats);
    expect(voices.get("claudeopus")).toBe(CONTESTANT_VOICES.opus);
    const haikus = ["claudehaiku1", "claudehaiku2", "claudehaiku3"].map((id) => voices.get(id));
    expect(new Set(haikus).size).toBe(3);
    for (const id of haikus) expect(Object.values(CONTESTANT_VOICES)).not.toContain(id);
  });

  it("voices narration with the narrator and a seat's lines with its voice; a host's lines and cards stay text", () => {
    const cast = castVoices([seat("gptsol", "sol")]);
    expect(cast(line("narration"))).toBe(NARRATOR_VOICE);
    expect(cast(line("said", "gptsol"))).toBe(CONTESTANT_VOICES.sol);
    expect(cast(line("aside", "gptsol"))).toBe(CONTESTANT_VOICES.sol);
    expect(cast(line("host"))).toBeUndefined();
  });

  it("gives EgoDeathSeason The Amethyst orb and their ElevenLabs voice", () => {
    const ego: Seat = { seatId: "egodeathseason", contestantId: "egodeathseason", displayName: "EgoDeathSeason", agentKind: "human" };
    expect(CAST.egodeathseason).toBe("amethyst");
    expect(castSeats([ego])[0]?.look).toBe(LOOKS.amethyst);
    expect(CONTESTANT_VOICES.egodeathseason).toBe("rIx8PL4fqjMLvnRvSwlw");
    expect(seatVoices([ego]).get("egodeathseason")).toBe("rIx8PL4fqjMLvnRvSwlw");
  });
});
