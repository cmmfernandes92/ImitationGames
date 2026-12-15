import type { SeatId } from "@ig/core/domain";
import type { HungerGamesEffect, Move, Numbers } from "./beats.ts";
import { alive, fogNights, type HungerGamesScreen } from "./state.ts";

/**
 * Pure state-to-effects settlement for the Hunger Games places: turns a folded `HungerGamesScreen` into the
 * minimal sequence of `HungerGamesEffect`s that puts either the arena or the Gamemakers' room into that state
 * at once (for episode entry, cuts between places, seeks, reconnects, and rewatch starts).
 */

const LIGHT: Readonly<Record<string, string>> = {
  morning: "morning",
  talk: "morning",
  orders: "day",
  resolution: "dusk",
  night: "night",
};

/** Returns effects that put `place` (`"arena"` or `"room"`) into the presented `state` at once. */
export function settleHungerGames(state: HungerGamesScreen, place: string): readonly HungerGamesEffect[] {
  if (place === "room") return settleRoom(state);
  if (place === "arena") return settleArena(state);
  return [];
}

function settleArena(state: HungerGamesScreen): readonly HungerGamesEffect[] {
  const out: HungerGamesEffect[] = [];

  out.push({ type: "light", name: LIGHT[state.phase] ?? "day" });

  // Place every living tribute plus any dead tribute whose fallen items still lie where it died.
  const moves: Move[] = [];
  const dead: SeatId[] = [];
  for (const id of state.order) {
    const t = state.tributes[id];
    if (!t) continue;
    if (t.alive) {
      moves.push({ seat: t.id, from: { hex: t.hex, slot: t.slot }, to: { hex: t.hex, slot: t.slot } });
    } else {
      const f = state.fallen[t.id];
      if (f) moves.push({ seat: t.id, from: { hex: f.hex, slot: f.slot }, to: { hex: f.hex, slot: f.slot } });
      dead.push(t.id);
    }
  }
  if (moves.length) out.push({ type: "travel", moves });

  for (const [id, f] of Object.entries(state.fallen)) {
    if (f.kinds.length) out.push({ type: "fall", seat: id as SeatId, kinds: f.kinds });
  }
  for (const id of dead) out.push({ type: "out", seat: id });

  const vitals: Record<SeatId, Numbers> = {};
  for (const id of state.order) {
    const t = state.tributes[id];
    if (t) vitals[id] = { food: t.food, hearts: t.hearts };
  }
  if (Object.keys(vitals).length) out.push({ type: "hunger", tributes: vitals });

  // `state.pods` includes heap pods; emit board-only pod counts first, then each heap (`pile` adds them back).
  const heapedByHex: Record<string, number> = {};
  for (const h of Object.values(state.heaps)) {
    if (h.count > 0) heapedByHex[h.hex] = (heapedByHex[h.hex] ?? 0) + h.count;
  }
  for (const [hex, count] of Object.entries(state.pods)) {
    const boardOnly = Math.max(0, count - (heapedByHex[hex] ?? 0));
    if (boardOnly > 0) out.push({ type: "pods", hex, count: boardOnly });
  }
  for (const [id, h] of Object.entries(state.heaps)) {
    if (h.count > 0) out.push({ type: "pile", seat: id as SeatId, hex: h.hex, slot: h.slot, count: h.count });
  }

  out.push({ type: "fog", nights: fogNights(state) });

  const pendingStirs = state.night.stirs.flat();
  const swarmSeats = alive(state).filter((id) => {
    const hex = state.tributes[id]?.hex;
    return hex !== undefined && Object.values(state.mutts).some((hs) => hs.includes(hex)) && !pendingStirs.includes(hex);
  });
  if (swarmSeats.length) out.push({ type: "swarm", seats: swarmSeats });

  if (Object.keys(state.out).length) out.push({ type: "ready", seats: state.out });

  return out;
}

function settleRoom(state: HungerGamesScreen): readonly HungerGamesEffect[] {
  const out: HungerGamesEffect[] = [];
  const moves: Move[] = [];
  const dead: SeatId[] = [];
  for (const id of state.order) {
    const t = state.tributes[id];
    if (!t) continue;
    if (t.alive) moves.push({ seat: t.id, from: { hex: t.hex, slot: t.slot }, to: { hex: t.hex, slot: t.slot } });
    else dead.push(t.id);
  }
  if (moves.length) out.push({ type: "travel", moves });
  for (const id of dead) out.push({ type: "out", seat: id });
  if (state.closed.length) out.push({ type: "close", hexes: state.closed });
  const mutts = Object.values(state.mutts).flat();
  if (mutts.length) out.push({ type: "mutts", hexes: mutts });
  return out;
}
