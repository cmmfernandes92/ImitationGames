import type { EventEnvelope } from "@ig/core/domain";
import { CORNUCOPIA, placeHexes } from "./board.ts";
import {
  addPods,
  afterNight,
  diedBy,
  drawnFrom,
  droppedBy,
  hold,
  putAway,
  readied,
  settled,
  tribute,
  unsplit,
  without,
} from "./state/queries.ts";
import { initialScreen, type HungerGamesScreen, type Shown } from "./state/types.ts";

export {
  initialScreen,
  type HeldAside,
  type HeldDeath,
  type HungerGamesScreen,
  type Night,
  type Shown,
  type ShownOf,
  type Tribute,
} from "./state/types.ts";
export {
  afterNight,
  alive,
  diedBy,
  drawnFrom,
  dropAsides,
  droppedBy,
  fogNights,
  holding,
  hungered,
  hurtBy,
  nameOf,
  readied,
  settled,
  standing,
} from "./state/queries.ts";

/** Folds one presented event into the state. Pure. */
export function applyToScreen(state: HungerGamesScreen, envelope: EventEnvelope): HungerGamesScreen {
  const e = envelope.event as Shown;
  if (e.type === "moved") {
    const t = state.tributes[e.tribute];
    return t ? { ...state, moves: [...state.moves, { seat: t.id, from: { hex: t.hex, slot: t.slot }, to: { hex: e.to, slot: e.slot } }] } : state;
  }
  // anything else: the held moves have been shown
  const s = settled(state);
  const atNight = s.phase === "night";
  switch (e.type) {
    case "episode_started":
      return {
        ...initialScreen(),
        seats: e.seats,
        order: e.seats.map((seat) => seat.seatId),
        tributes: Object.fromEntries(e.seats.map((seat) => [seat.seatId, { id: seat.seatId, name: seat.displayName, alive: true, hex: CORNUCOPIA, slot: 0, hearts: 0, food: 0, items: [], kills: 0 }])),
      };
    case "arena_opened": {
      const c = e.config;
      const tributes = Object.fromEntries(Object.entries(s.tributes).map(([id, t]) => [id, { ...t, hearts: c.startHearts, food: c.startFood }]));
      return { ...s, tributes, limits: { hearts: c.maxHearts, food: c.maxFood, items: c.itemSlots } };
    }
    case "placed":
      return tribute(s, e.tribute, { hex: e.hex, slot: e.slot });
    case "stock_seeded": {
      const hex = placeHexes(e.place)[0];
      return hex ? { ...s, pods: addPods(s.pods, hex, e.items.length) } : s;
    }
    case "pile_added":
      return { ...s, pods: addPods(s.pods, e.hex, e.items.length) };
    case "phase_started": {
      const next = atNight ? afterNight(s) : s; // (a night with no sky at its end)
      return {
        ...next,
        day: e.round,
        phase: e.phase,
        fallen: {},
        heaps: e.phase === "morning" ? {} : next.heaps, // a new day: the heaps' pods are the hexes' own now
        ...(e.phase === "talk" || e.phase === "night" ? { out: {}, talking: [] } : {}),
      };
    }
    case "conversation":
      return { ...s, talking: e.members };
    case "aside":
      return e.text.trim() ? { ...s, asides: [...s.asides, { requestId: e.requestId, seat: e.seat, text: e.text }] } : s;
    case "orders_submitted":
      return { ...s, out: { ...s.out, [e.tribute]: readied(e, s) } };
    case "sponsor_food":
      return { ...s, split: { ...s.split, sponsor: e } };
    case "parachute_opened": {
      const t = s.tributes[e.tribute];
      if (!t) return s;
      return unsplit(tribute(s, t.id, { food: e.foodAfter, items: e.disposition === "kept" ? [...t.items, e.item] : t.items }), "sponsor");
    }
    case "cornucopia_restocked":
      return { ...s, pods: addPods(s.pods, CORNUCOPIA, e.items.length) };
    case "item_used": {
      const t = s.tributes[e.tribute];
      if (!t) return s;
      return putAway(tribute(s, t.id, { food: e.foodAfter, hearts: e.heartsAfter, items: t.items.filter((i) => i.id !== e.item.id) }), t.id, e.item.kind);
    }
    case "trap_set":
    case "spyglass_used": {
      const t = s.tributes[e.tribute];
      return t ? putAway(tribute(s, t.id, { items: t.items.filter((i) => i.id !== e.item.id) }), t.id, e.item.kind) : s;
    }
    case "item_given": {
      const from = s.tributes[e.from];
      const to = s.tributes[e.to];
      if (!from || !to) return s;
      return tribute(tribute(s, from.id, { items: from.items.filter((i) => i.id !== e.item.id) }), to.id, { items: [...to.items, e.item] });
    }
    case "item_dropped": {
      const t = s.tributes[e.tribute];
      return t ? { ...tribute(s, t.id, { items: t.items.filter((i) => i.id !== e.item.id) }), pods: addPods(s.pods, e.hex, 1) } : s;
    }
    case "struck":
      return tribute(s, e.tribute, { hearts: e.heartsAfter });
    case "trap_sprung":
      return { ...s, split: { ...s.split, sprung: e } };
    case "trap_triggered":
      return unsplit(tribute(s, e.victim, { hearts: e.heartsAfter }), "sprung");
    case "died":
      return { ...s, split: { ...s.split, died: e } };
    case "death_cause": {
      const rest = unsplit(s, "died");
      if (atNight) return hold(rest, "deaths", { tribute: e.tribute, cause: e.cause });
      const t = s.tributes[e.tribute];
      if (!t) return rest;
      const fallen = t.items.length ? { ...rest.fallen, [t.id]: { hex: t.hex, slot: t.slot, kinds: t.items.map((i) => i.kind) } } : rest.fallen;
      const killed = diedBy({ ...rest, fallen }, t.id);
      const killer = e.killer ? killed.tributes[e.killer] : undefined;
      return killer ? tribute(killed, killer.id, { kills: killer.kills + 1 }) : killed;
    }
    case "drew": {
      const t = s.tributes[e.tribute];
      if (!t) return s;
      let next = s;
      const from = drawnFrom(e);
      // one left goes back where it was (HG1-RES-8): the hex keeps as many as before
      if (from && (s.pods[from] ?? 0) > 0 && e.disposition !== "left") {
        next = { ...next, pods: { ...next.pods, [from]: (next.pods[from] ?? 0) - 1 } };
        // a heap's pod first: the last heap to fall there
        const heap = Object.entries(next.heaps).filter(([, h]) => h.hex === from && h.count > 0).at(-1);
        if (heap) next = { ...next, heaps: { ...next.heaps, [heap[0]]: { ...heap[1], count: heap[1].count - 1 } } };
      }
      return tribute(next, t.id, { food: e.foodAfter, hearts: e.heartsAfter, items: e.disposition === "kept" ? [...t.items, e.item] : t.items });
    }
    case "pod_taken": {
      const k = s.tributes[e.killer];
      const v = s.tributes[e.victim];
      if (!k || !v) return s;
      const kept = k.items.filter((i) => i.id !== e.dropped?.id);
      let next = tribute(s, k.id, { items: e.disposition === "kept" ? [...kept, e.item] : kept });
      next = tribute(next, v.id, { items: v.items.filter((i) => i.id !== e.item.id) });
      const f = next.fallen[v.id];
      if (f) {
        const kinds = [...f.kinds];
        kinds.splice(kinds.indexOf(e.item.kind), 1);
        next = { ...next, fallen: kinds.length ? { ...next.fallen, [v.id]: { ...f, kinds } } : without(next.fallen, v.id) };
      }
      // an item the killer let go to make room joins the pile where the dead fell
      if (e.dropped) next = { ...next, pods: addPods(next.pods, e.hex, 1) };
      return next;
    }
    case "pod_used":
      return tribute(s, e.tribute, { food: e.foodAfter, hearts: e.heartsAfter });
    case "items_dropped":
      return atNight ? hold(s, "drops", e) : droppedBy(s, e);
    case "hunger":
      return hold(s, "hunger", e);
    case "healed":
      return tribute(s, e.tribute, { hearts: e.heartsAfter });
    case "damaged":
      return atNight ? hold(s, "hurts", e) : tribute(s, e.tribute, { hearts: e.heartsAfter });
    case "hexes_closed":
      return hold({ ...s, closed: [...s.closed, ...e.hexes], closing: { [e.sector]: s.day, ...s.closing } }, "closed", e, true);
    case "muttations_stir": {
      const hexes = placeHexes(e.place);
      return hold({ ...s, mutts: { ...s.mutts, [e.place]: hexes } }, "stirs", hexes, true);
    }
    case "muttations_leave":
      return hold({ ...s, mutts: without(s.mutts, e.place) }, "leaves", placeHexes(e.place));
    case "night_sky":
      return afterNight(s);
    case "revived":
      return tribute(afterNight(s), e.tribute, { alive: true, hearts: e.heartsAfter });
    case "game_over":
      return { ...afterNight(s), winner: e.winner };
    default:
      return s;
  }
}
