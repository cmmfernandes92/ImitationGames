import type { SeatId } from "@ig/core/domain";
import type { Item, PodKind } from "@ig/hunger-games/contract";
import type { HungerGamesEffect } from "../beats.ts";
import type { HungerGamesScreen, Tribute } from "../state.ts";

/**
 * Pure projection of mid-event `HungerGamesEffect`s onto the last committed `HungerGamesScreen`, so the
 * tribute cards update in step with the 3D arena (hearts, food, phase, deaths, and items) without `Beat.state`.
 */

function patchTribute(state: HungerGamesScreen, seat: SeatId, change: Partial<Tribute>): HungerGamesScreen {
  const t = state.tributes[seat];
  if (!t) return state;
  return { ...state, tributes: { ...state.tributes, [seat]: { ...t, ...change } } };
}

function removeOneKind(items: readonly Item[], kind: PodKind): readonly Item[] {
  const index = items.findIndex((item) => item.kind === kind);
  if (index < 0) return items;
  return [...items.slice(0, index), ...items.slice(index + 1)];
}

function appendKind(items: readonly Item[], kind: PodKind, seq: number): readonly Item[] {
  return [...items, { id: `pending-${seq}`, kind }];
}

/** Returns `state` with all effects played during the current beat applied for the HUD. */
export function applyHudEffects(state: HungerGamesScreen, effects: readonly HungerGamesEffect[]): HungerGamesScreen {
  if (!effects.length) return state;
  let next = state;
  effects.forEach((e, i) => {
    switch (e.type) {
      case "clock":
        next = { ...next, day: e.day, phase: e.phase };
        break;
      case "use": {
        const t = next.tributes[e.seat];
        if (!t) break;
        next = patchTribute(next, e.seat, {
          ...(e.food !== undefined ? { food: e.food } : {}),
          ...(e.hearts !== undefined ? { hearts: e.hearts } : {}),
          items: removeOneKind(t.items, e.kind),
        });
        break;
      }
      case "open": {
        const t = next.tributes[e.seat];
        if (!t) break;
        next = patchTribute(next, e.seat, {
          food: e.food,
          ...(!e.used ? { items: appendKind(t.items, e.kind, i) } : {}),
        });
        break;
      }
      case "draw": {
        const t = next.tributes[e.seat];
        if (!t) break;
        next = patchTribute(next, e.seat, {
          food: e.food,
          hearts: e.hearts,
          ...(e.disposition === "kept" ? { items: appendKind(t.items, e.kind, i) } : {}),
        });
        break;
      }
      case "strike":
        if (e.hit && e.hearts !== null) next = patchTribute(next, e.at, { hearts: e.hearts });
        break;
      case "trap":
      case "hurt":
      case "choke":
      case "rest":
        next = patchTribute(next, e.seat, { hearts: e.hearts });
        break;
      case "card":
        next = patchTribute(next, e.seat, {
          ...(e.numbers.food !== undefined ? { food: e.numbers.food } : {}),
          ...(e.numbers.hearts !== undefined ? { hearts: e.numbers.hearts, ...(e.numbers.hearts > 0 ? { alive: true } : {}) } : {}),
        });
        break;
      case "hunger":
        for (const [id, numbers] of Object.entries(e.tributes)) {
          next = patchTribute(next, id as SeatId, { food: numbers.food, hearts: numbers.hearts });
        }
        break;
      case "out":
        next = patchTribute(next, e.seat, { alive: false, hearts: 0 });
        break;
      case "take": {
        const t = next.tributes[e.seat];
        if (!t || e.dropped === null) break;
        next = patchTribute(next, e.seat, { items: removeOneKind(t.items, e.dropped) });
        break;
      }
      case "light":
      case "speak":
      case "whisper":
      case "look":
      case "turn":
      case "travel":
      case "mark":
      case "ready":
      case "drop":
      case "pods":
      case "fall":
      case "pile":
      case "search":
      case "aim":
      case "swing":
      case "close":
      case "mutts":
      case "fog":
      case "leave":
      case "swarm":
      case "sting":
        break;
      default: {
        const exhaustive: never = e;
        return exhaustive;
      }
    }
  });
  return next;
}
