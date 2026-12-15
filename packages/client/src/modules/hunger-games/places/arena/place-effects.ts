import type { SeatId } from "@ig/core/domain";
import type { HungerGamesEffect } from "../../beats.ts";
import type { SlotIndex } from "../../board/recipes/slots.ts";
import type { HeartChange } from "../../tags/tags.ts";
import type { ArenaField } from "./field/types.ts";
import type { HeldItems } from "./held.ts";
import type { ArenaLoot } from "./loot.ts";
import type { HexMarks } from "./mark.ts";
import { playChoke, playDraw, playSearch, playTrap, playUse, type ArenaEffectState } from "./place-effect-acts.ts";
import { applyArenaEffects } from "./place-set.ts";
import type { ArenaSpoils } from "./spoils.ts";
import type { ArenaStrikes } from "./strike.ts";
import type { ArenaTributes } from "./tributes-fx.ts";

/**
 * Exhaustive animated `play(effect)` handler for all `HungerGamesEffect` members in the arena, paired with
 * instant settlement (`applyArenaEffects`).
 */

export type { ArenaEffectState } from "./place-effect-acts.ts";

/** Effect playback and instant-set handler owned by the arena place. */
export interface ArenaEffects {
  readonly state: ArenaEffectState;
  play(e: HungerGamesEffect): number;
  set(effects: readonly HungerGamesEffect[]): void;
}

/** Creates the arena's exhaustive `play` and `set` effect handlers. */
export function makeArenaEffects({
  field,
  tributes,
  held,
  loot,
  spoils,
  strikes,
  marks,
  resetCamera,
}: {
  readonly field: ArenaField;
  readonly tributes: ArenaTributes;
  readonly held: HeldItems;
  readonly loot: ArenaLoot;
  readonly spoils: ArenaSpoils;
  readonly strikes: ArenaStrikes;
  readonly marks: HexMarks;
  readonly resetCamera: () => void;
}): ArenaEffects {
  const state: ArenaEffectState = {
    pods: {},
    hearts: {},
    maxHearts: 3,
    spots: new Map(),
    outSeats: new Set(),
    lying: [],
    extra: {},
  };

  const setLight = (name: string): void => {
    if (field.time !== name) field.setTime(name);
  };

  const noteHearts = (seat: SeatId, has: number): void => {
    state.hearts[seat] = has;
    if (has > state.maxHearts) state.maxHearts = has;
  };

  const heartsNow = (seat: SeatId, has: number): HeartChange => {
    const had = state.hearts[seat] ?? state.maxHearts;
    noteHearts(seat, has);
    return { had: Math.max(had, has), has, of: state.maxHearts };
  };

  const showPods = (): void => {
    field.setPods(Object.fromEntries(Object.entries(state.pods).map(([hex, n]) => [hex, Math.max(0, n - spoils.heaped(hex))])));
  };

  const after = (seconds: number, then: () => void): void => {
    let t = 0;
    tributes.run({
      update(dt) {
        t += dt;
        if (t < seconds) return false;
        then();
        return true;
      },
    });
  };

  const actEnv = { state, field, tributes, held, loot, spoils, noteHearts, heartsNow, showPods, after };

  function play(e: HungerGamesEffect): number {
    switch (e.type) {
      case "clock":
        if (e.phase === "morning") {
          spoils.clear();
          state.lying.length = 0;
          showPods();
        }
        return 0;
      case "light":
        setLight(e.name);
        return 0;
      case "speak":
        tributes.hush();
        tributes.speak(e.seat, e.to ?? []);
        return 0;
      case "whisper":
        tributes.hush();
        tributes.speak(null);
        return tributes.whisper(e.seat, e.to);
      case "look":
        tributes.look(e.seat, e.at);
        return 0;
      case "turn":
        tributes.look(e.seat, e.toward ? { toward: e.toward } : null);
        return 0;
      case "mark":
        if (tributes.has(e.seat)) marks.show(e.hex, tributes.accent(e.seat), e.seconds);
        return 0;
      case "ready": {
        const ids = Object.keys(e.seats) as SeatId[];
        if (!ids.length) {
          held.clear();
          return 0;
        }
        for (const id of ids) if (tributes.has(id)) held.set(id, tributes.holder(id), e.seats[id] ?? []);
        return 0.5;
      }
      case "use":
        return playUse(actEnv, e);
      case "drop": {
        if (!tributes.has(e.seat)) return 0;
        const d = loot.drop(e.seat);
        state.extra.drop = d;
        tributes.lookAll(d.watch);
        return d.seconds;
      }
      case "open": {
        tributes.speak(null);
        const w = loot.waiting(e.seat);
        state.extra.pod = w?.at ?? null;
        tributes.look(e.seat, w?.group.position ?? null);
        return loot.open(e.seat, e.kind);
      }
      case "draw":
        return playDraw(actEnv, e);
      case "travel":
        for (const m of e.moves) {
          state.spots.set(m.seat, m.to);
          state.outSeats.delete(m.seat);
        }
        state.extra.going = e.moves.map((m) => field.slotPoint(m.to.hex, m.to.slot as SlotIndex));
        return tributes.travel(e.moves);
      case "aim":
        return strikes.aim(e.seat, e.at);
      case "strike": {
        const had = state.hearts[e.at] ?? state.maxHearts;
        const has = e.hearts ?? had;
        const shown = e.hit ? { had, has, of: state.maxHearts } : null;
        if (e.hit) noteHearts(e.at, has);
        return e.weapon === "bow"
          ? strikes.shoot(e.seat, e.at, { hit: e.hit, hearts: shown })
          : strikes.lunge(e.seat, e.at, { weapon: e.weapon, hit: e.hit, hearts: shown });
      }
      case "pods":
        state.pods = { ...state.pods, [e.hex]: e.count };
        showPods();
        return 0;
      case "swing": {
        if (!tributes.has(e.seat)) return 0;
        const g = tributes.ground(e.seat);
        const to = tributes.has(e.at) ? tributes.ground(e.at) : field.cornucopia.group.position;
        const way = to.clone().sub(g).setY(0).normalize();
        return strikes.lunge(e.seat, null, { weapon: e.weapon, hit: false, point: g.clone().addScaledVector(way, 2.5) });
      }
      case "trap":
        return playTrap(actEnv, e);
      case "rest":
        if (tributes.has(e.seat)) tributes.hurt(e.seat, heartsNow(e.seat, e.hearts));
        return 2.8;
      case "search":
        return playSearch(actEnv, e);
      case "fog":
        field.closure.spread(e.nights);
        return 9;
      case "choke":
        return playChoke(actEnv, e);
      case "hurt":
        if (tributes.has(e.seat)) tributes.hurt(e.seat, heartsNow(e.seat, e.hearts));
        return 2.8;
      case "card": {
        if (e.numbers.hearts !== undefined) {
          noteHearts(e.seat, e.numbers.hearts);
          if (e.numbers.hearts > 0 && state.outSeats.has(e.seat)) {
            state.outSeats.delete(e.seat);
            const spot = state.spots.get(e.seat);
            if (spot && !tributes.has(e.seat)) {
              const current = tributes.all().map((id) => {
                const t = tributes.seat(id)!;
                return { id, hex: t.hex, slot: t.slot };
              });
              tributes.set([...current, { id: e.seat, hex: spot.hex, slot: spot.slot as SlotIndex }]);
            }
          }
        }
        return 0;
      }
      case "hunger":
        for (const [id, numbers] of Object.entries(e.tributes)) noteHearts(id as SeatId, numbers.hearts);
        return 0;
      case "swarm":
        for (const id of e.seats) if (tributes.has(id)) field.swarms.stir(id, tributes.ground(id));
        return 7;
      case "sting":
        for (const id of e.seats) field.swarms.strike(id);
        return 6;
      case "leave":
        for (const id of field.swarms.ids()) {
          const g = field.swarms.ground(id);
          const hex = g ? field.hexAt(g.x, g.z) : null;
          if (e.seats.includes(id as SeatId) || (hex !== null && e.hexes.includes(hex))) field.swarms.leave(id);
        }
        return 0;
      case "out": {
        state.outSeats.add(e.seat);
        if (!tributes.has(e.seat)) return 0;
        const seat = e.seat;
        after(0, () => tributes.die(seat));
        return 1.5;
      }
      case "fall":
        return tributes.has(e.seat)
          ? spoils.fall(e.seat, e.kinds, { from: tributes.middle(e.seat).clone(), ground: tributes.ground(e.seat).clone() })
          : 0;
      case "take": {
        state.extra.pod = tributes.has(e.seat) ? tributes.beside(e.seat, 0.95) : null;
        if (e.dropped !== null) {
          const hex = tributes.seat(e.seat)?.hex ?? state.spots.get(e.seat)?.hex;
          if (hex) {
            state.pods = { ...state.pods, [hex]: (state.pods[hex] ?? 0) + 1 };
            showPods();
          }
        }
        return spoils.take(e.seat, e.from, e.kind);
      }
      case "pile": {
        const p = field.slotPoint(e.hex, e.slot as SlotIndex);
        const seconds = spoils.pile(e.seat, { hex: e.hex, count: e.count, ground: p });
        state.lying.push(p);
        state.pods = { ...state.pods, [e.hex]: (state.pods[e.hex] ?? 0) + e.count };
        showPods();
        return seconds;
      }
      case "close":
      case "mutts":
        return 0;
      default: {
        const exhaustive: never = e;
        return exhaustive;
      }
    }
  }

  return {
    state,
    play,
    set: (effects) => applyArenaEffects({ state, field, tributes, held, loot, spoils, strikes, marks, setLight, noteHearts, showPods, resetCamera }, effects),
  };
}
