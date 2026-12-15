import type { SeatId } from "@ig/core/domain";
import type { Coverage } from "../../../stage/kit/cinematographer/coverage.ts";
import type { Roles, Subject } from "../../../stage/kit/cinematographer/world.ts";
import type { HungerGamesShot } from "../beats.ts";
import type { ArenaNamedShot } from "./arena-shots.ts";

/**
 * The Hunger Games' camera coverage (glossary: Coverage): how each conversational or orders moment is filmed by
 * the kit's cinematographer, with secondary coverage (`else`) and named-framing (`fallback`) chains.
 */

/** Shot kinds handled by the cinematographer coverage set, including the internal `across` fallback. */
export type CoverageShot =
  | Extract<HungerGamesShot, { readonly name: "aside" | "talk" | "whisper" | "orders" | "two" }>
  | { readonly name: "across"; readonly a: SeatId; readonly b: SeatId };

/** Coverage name keys in `COVERAGE`. */
export type CoverageName = CoverageShot["name"];

/** One Hunger Games coverage entry: kit `Coverage` plus optional fallback coverage or named shot. */
export interface HungerGamesCoverage<S extends CoverageShot = CoverageShot> extends Coverage {
  readonly name: S["name"];
  readonly else?: (shot: S) => CoverageShot;
  readonly fallback?: (shot: S) => ArenaNamedShot;
}

/** Two tributes further apart than this (metres) are not filmed side by side. */
const APART = 7;

const single = (value: Roles[string]): Subject | null => (value && !Array.isArray(value) ? (value as Subject) : null);

/** Camera coverage definitions for Hunger Games moments (`aside`, `talk`, `whisper`, `orders`, `two`, `across`). */
export const COVERAGE: { readonly [K in CoverageName]: HungerGamesCoverage<Extract<CoverageShot, { readonly name: K }>> } = {
  aside: {
    name: "aside",
    roles: ["seat"],
    start: { see: ["seat"], face: "seat", size: "close", height: "level" },
    move: { kind: "push", push: 0.78 },
    hold: 0,
    carry: { from: ["talk"] },
    fallback: (shot) => ({ name: "seat", seat: shot.seat, near: true }),
  },
  talk: {
    name: "talk",
    roles: ["speaker"],
    start: {
      see: ["speaker"],
      face: "speaker",
      size: "medium",
      height: "eye",
      within: 55,
      lead: 0.13,
      behind: "horn",
      include: { near: 0.8, listeners: 0.3 },
    },
    move: { kind: "arc", arc: 15, rise: 0.25, closer: 0.92 },
    hold: 0.5,
    carry: { from: ["aside"], least: 22, most: 85, pace: 0.6 },
    fallback: (shot) => ({ name: "seat", seat: shot.speaker, to: shot.listeners }),
  },
  whisper: {
    name: "whisper",
    roles: ["from", "to"],
    start: { see: ["from", "to"], face: "from", over: "to", height: "low" },
    end: { see: ["from", "to"], face: "to", over: "from", height: "low" },
    move: { kind: "orbit", least: 70, most: 170 },
    hold: 1.5,
    else: (shot) => ({ name: "two", a: shot.from, b: shot.to }),
    fallback: (shot) => ({ name: "pair", seats: [shot.from, shot.to] }),
  },
  orders: {
    name: "orders",
    roles: ["seat", "toward"],
    pivot: "seat",
    start: { see: ["seat"], face: "seat", size: "close", height: "eye", within: 65, lead: 0.08 },
    end: { see: ["seat", "toward"], over: "seat", face: "toward", overAngle: 28, height: ["above", "high"], distance: [2.4, 3, 3.8, 4.6] },
    move: { kind: "orbit", least: 50, most: 160 },
    hold: 0.6,
    carry: { from: ["aside"], least: 35, most: 150 },
    else: (shot) => ({ name: "aside", seat: shot.seat }),
    fallback: (shot) => ({ name: "seat", seat: shot.seat, near: true }),
  },
  two: {
    name: "two",
    roles: ["a", "b"],
    start: { see: ["a", "b"], side: true, height: ["eye", "above"] },
    move: { kind: "arc", arc: 12, rise: 0.15 },
    hold: 0,
    variant: (roles) => {
      const a = single(roles.a);
      const b = single(roles.b);
      return a && b && a.at.distanceTo(b.at) > APART
        ? {
            pivot: "a",
            start: { see: ["a", "b"], over: "a", face: "b", overAngle: 20, height: "eye", distance: [2, 2.5, 3.1, 3.8] },
            move: { kind: "arc", arc: 10, rise: 0.3 },
          }
        : null;
    },
    else: (shot) => ({ name: "across", a: shot.a, b: shot.b }),
    fallback: (shot) => ({ name: "pair", seats: [shot.a, shot.b] }),
  },
  across: {
    name: "across",
    roles: ["a", "b"],
    start: { see: ["a", "b"], side: true, height: ["eye", "above"] },
    move: { kind: "arc", arc: 12, rise: 0.15 },
    hold: 0,
    fallback: (shot) => ({ name: "pair", seats: [shot.a, shot.b] }),
  },
};

/** Type guard checking whether a `HungerGamesShot` is filmed via `COVERAGE`. */
export const isCoverageShot = (
  shot: HungerGamesShot,
): shot is Extract<HungerGamesShot, { readonly name: "aside" | "talk" | "whisper" | "orders" | "two" }> => shot.name in COVERAGE;
