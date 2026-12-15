import type { SeatId } from "@ig/core/domain";
import type { PodKind, SectorId } from "@ig/hunger-games/contract";
import type { HungerGamesEffect, Spot } from "../../beats.ts";
import type { SlotIndex } from "../../board/recipes/slots.ts";
import type { ArenaField } from "./field/types.ts";
import type { HeldItems } from "./held.ts";
import type { ArenaLoot } from "./loot.ts";
import type { HexMarks } from "./mark.ts";
import type { ArenaEffectState } from "./place-effect-acts.ts";
import type { ArenaSpoils } from "./spoils.ts";
import type { ArenaStrikes } from "./strike.ts";
import type { ArenaTributes } from "./tributes-fx.ts";

/**
 * Instant, un-animated `set(effects)` application for the arena place (ADR 24): folds an ordered list of
 * `HungerGamesEffect`s (such as from `settleHungerGames`) and puts every arena subsystem into that state at once.
 */

/** Dependencies passed from `makeArenaEffects` to `applyArenaEffects`. */
export interface ArenaSetEnv {
  readonly state: ArenaEffectState;
  readonly field: ArenaField;
  readonly tributes: ArenaTributes;
  readonly held: HeldItems;
  readonly loot: ArenaLoot;
  readonly spoils: ArenaSpoils;
  readonly strikes: ArenaStrikes;
  readonly marks: HexMarks;
  readonly setLight: (name: string) => void;
  readonly noteHearts: (seat: SeatId, has: number) => void;
  readonly showPods: () => void;
  readonly resetCamera: () => void;
}

/** Resets the arena and applies `effects` immediately with no animations. */
export function applyArenaEffects(env: ArenaSetEnv, effects: readonly HungerGamesEffect[]): void {
  const { state, field, tributes, held, loot, spoils, strikes, marks, setLight, noteHearts, showPods, resetCamera } = env;
  loot.clear();
  strikes.clear();
  spoils.clear();
  held.clear();
  marks.clear();
  field.swarms.clear();
  state.lying.length = 0;
  state.pods = {};
  state.hearts = {};
  state.spots.clear();
  state.outSeats.clear();
  resetCamera();

  let lightName: string | null = null;
  const aliveSpots = new Map<SeatId, Spot>();
  const fallen = new Map<SeatId, PodKind[]>();
  const heaps = new Map<SeatId, { readonly hex: string; readonly slot: number; count: number }>();
  const readySeats = new Map<SeatId, readonly PodKind[]>();
  const swarmSeats = new Set<SeatId>();
  let fog: Partial<Record<SectorId, number>> = {};

  for (const e of effects) {
    switch (e.type) {
      case "light":
        lightName = e.name;
        break;
      case "clock":
        if (e.phase === "morning") heaps.clear();
        break;
      case "travel":
        for (const m of e.moves) {
          state.spots.set(m.seat, m.to);
          aliveSpots.set(m.seat, m.to);
          state.outSeats.delete(m.seat);
        }
        break;
      case "out":
        aliveSpots.delete(e.seat);
        readySeats.delete(e.seat);
        swarmSeats.delete(e.seat);
        state.outSeats.add(e.seat);
        break;
      case "pods":
        state.pods[e.hex] = e.count;
        break;
      case "draw":
        noteHearts(e.seat, e.hearts);
        if (e.disposition !== "left" && e.hex && state.pods[e.hex]) {
          state.pods[e.hex] = state.pods[e.hex]! - 1;
          const matching = [...heaps.values()].filter((h) => h.hex === e.hex && h.count > 0).at(-1);
          if (matching) matching.count -= 1;
        }
        break;
      case "fall":
        fallen.set(e.seat, [...e.kinds]);
        break;
      case "take": {
        const list = fallen.get(e.from);
        if (list) {
          const idx = list.indexOf(e.kind);
          if (idx >= 0) list.splice(idx, 1);
          if (!list.length) fallen.delete(e.from);
        }
        if (e.dropped !== null) {
          const hex = state.spots.get(e.seat)?.hex;
          if (hex) state.pods[hex] = (state.pods[hex] ?? 0) + 1;
        }
        break;
      }
      case "pile":
        fallen.delete(e.seat);
        heaps.set(e.seat, { hex: e.hex, slot: e.slot, count: e.count });
        state.pods[e.hex] = (state.pods[e.hex] ?? 0) + e.count;
        break;
      case "ready": {
        const ids = Object.keys(e.seats) as SeatId[];
        if (!ids.length) readySeats.clear();
        else for (const id of ids) readySeats.set(id, e.seats[id] ?? []);
        break;
      }
      case "use":
        if (e.hearts !== undefined) noteHearts(e.seat, e.hearts);
        readySeats.set(e.seat, (readySeats.get(e.seat) ?? []).filter((k) => k !== e.kind));
        break;
      case "fog":
        fog = { ...e.nights };
        break;
      case "swarm":
        for (const id of e.seats) swarmSeats.add(id);
        break;
      case "leave":
        for (const id of [...swarmSeats]) {
          const hex = state.spots.get(id)?.hex;
          if (e.seats.includes(id) || (hex !== undefined && e.hexes.includes(hex))) swarmSeats.delete(id);
        }
        break;
      case "hunger":
        for (const [id, numbers] of Object.entries(e.tributes)) noteHearts(id as SeatId, numbers.hearts);
        break;
      case "card":
        if (e.numbers.hearts !== undefined) {
          noteHearts(e.seat, e.numbers.hearts);
          if (e.numbers.hearts > 0 && state.outSeats.has(e.seat)) {
            state.outSeats.delete(e.seat);
            const spot = state.spots.get(e.seat);
            if (spot) aliveSpots.set(e.seat, spot);
          }
        }
        break;
      case "strike":
        if (e.hit && e.hearts !== null) noteHearts(e.at, e.hearts);
        break;
      case "trap":
      case "hurt":
      case "choke":
      case "rest":
        noteHearts(e.seat, e.hearts);
        break;
      case "speak":
      case "whisper":
      case "look":
      case "turn":
      case "mark":
      case "drop":
      case "open":
      case "search":
      case "aim":
      case "swing":
      case "sting":
      case "close":
      case "mutts":
        break;
      default: {
        const exhaustive: never = e;
        return exhaustive;
      }
    }
  }

  if (lightName) setLight(lightName);
  tributes.set([...aliveSpots.entries()].map(([id, spot]) => ({ id, hex: spot.hex, slot: spot.slot as SlotIndex })));
  field.setClosed(fog);
  for (const id of swarmSeats) {
    if (tributes.has(id)) {
      field.swarms.stir(id, tributes.ground(id));
      field.swarms.settle(id);
    }
  }
  for (const [id, kinds] of readySeats) {
    if (tributes.has(id) && kinds.length) held.set(id, tributes.holder(id), kinds);
  }
  for (const [id, kinds] of fallen) {
    const spot = state.spots.get(id);
    if (spot && kinds.length) spoils.lay(id, kinds, field.slotPoint(spot.hex, spot.slot as SlotIndex));
  }
  for (const [id, h] of heaps) {
    if (h.count > 0) {
      const p = field.slotPoint(h.hex, h.slot as SlotIndex);
      spoils.heap(id, h.hex, p, h.count);
      state.lying.push(p);
    }
  }
  showPods();
}
