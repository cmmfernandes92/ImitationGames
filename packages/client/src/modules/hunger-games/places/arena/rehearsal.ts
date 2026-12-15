import type { SeatId } from "@ig/core/domain";
import type { PodKind } from "@ig/hunger-games/contract";
import * as THREE from "three";
import type { HungerGamesEffect, Spot } from "../../beats.ts";
import { CORNUCOPIA } from "../../board/geometry.ts";

/**
 * A short run through everything the arena only builds when it happens (a parachute, an arrow, a pile of things), played
 * out by the real tributes round the Cornucopia while the place is being prepared. Each shader it needs is then compiled
 * before the show, not in the middle of it.
 */

/** What the rehearsal plays on. */
export interface RehearsalStage {
  readonly seats: readonly SeatId[];
  readonly play: (effect: HungerGamesEffect) => number;
  readonly set: (effects: readonly HungerGamesEffect[]) => void;
  /** Moves everything that is playing on by `dt` seconds. */
  readonly step: (dt: number) => void;
  readonly draw: () => Promise<void>;
}

/** The kinds of things that lie on the ground or are held: between them, every shader the items use. */
const KINDS: readonly PodKind[] = ["food", "medicine", "knife", "spear", "bow", "armour", "trap", "spyglass"];
const RING = ["1,0", "0,1", "-1,1", "-1,0", "0,-1", "1,-1"] as const;
const STEP = 0.1;

/** Where the rehearsal is watched from: near enough for the Cornucopia's floor to show its reflections. */
export const REHEARSAL_VIEW = { position: new THREE.Vector3(0, 7, 15), target: new THREE.Vector3(0, 0.5, 0) } as const;

/** Places the cast round the Cornucopia: its six free slots first, then the hexes about it. */
export function rehearsalSpots(seats: readonly SeatId[]): Map<SeatId, Spot> {
  return new Map(seats.map((seat, i) => [seat, (i < 6 ? { hex: CORNUCOPIA, slot: i + 1 } : { hex: RING[(i - 6) % 6]!, slot: Math.floor((i - 6) / 6) + 1 }) as Spot]));
}

/** Plays the rehearsal, drawing it where something new has appeared, and leaves the arena empty. */
export async function rehearse({ seats, play, set, step, draw }: RehearsalStage): Promise<void> {
  const spots = rehearsalSpots(seats);
  const cast = [...seats];
  const seat = (i: number): SeatId => cast[i % cast.length]!;
  const on = (seconds: number): void => {
    for (let t = 0; t < seconds; t += STEP) step(STEP);
  };
  if (cast.length < 2) return;
  const place = (): void =>
    set([
      { type: "travel", moves: [...spots].map(([id, to]) => ({ seat: id, from: to, to })) },
      { type: "pods", hex: CORNUCOPIA, count: 6 },
      { type: "ready", seats: { [seat(0)]: KINDS, [seat(1)]: ["bow"] } },
    ]);
  try {
    place();
    // what is said, marked and carried; a way walked; a parachute on its way down
    play({ type: "mark", seat: seat(0), hex: CORNUCOPIA, seconds: 4 });
    play({ type: "whisper", seat: seat(0), to: seat(1) });
    play({ type: "drop", seat: seat(2), kind: "food" });
    play({ type: "trap", seat: seat(3), hearts: 2 });
    play({ type: "draw", seat: seat(4), hex: CORNUCOPIA, kind: "medicine", disposition: "used", food: 3, hearts: 3 });
    play({ type: "travel", moves: [{ seat: seat(5), from: spots.get(seat(5))!, to: { hex: RING[3], slot: 4 } }] });
    play({ type: "strike", seat: seat(1), at: seat(0), weapon: "bow", hit: true, hearts: 2 });
    on(1);
    await draw();
    on(2);
    await draw();
    // the parachute lands, and its pod opens
    on(9);
    await draw();
    play({ type: "open", seat: seat(2), kind: "food", used: true, food: 3 });
    on(0.4);
    await draw();
    // a tribute dies, and its things fall and are piled up
    place();
    play({ type: "out", seat: seat(0) });
    play({ type: "fall", seat: seat(0), kinds: KINDS });
    on(0.6);
    await draw();
    on(2);
    play({ type: "take", seat: seat(1), from: seat(0), kind: "knife", dropped: null });
    on(0.6);
    await draw();
    on(3);
    play({ type: "pile", seat: seat(0), hex: CORNUCOPIA, slot: spots.get(seat(0))!.slot, count: 3 } as HungerGamesEffect);
    on(1);
    await draw();
  } finally {
    set([]);
  }
}
