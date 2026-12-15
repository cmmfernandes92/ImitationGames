import type { EpisodeEvent, EventEnvelope, Seat, SeatId } from "@ig/core/domain";
import { SECTORS } from "./board.ts";
import type { HungerGamesConfig, SectorId } from "./config.ts";
import type { GameEnding, HungerGamesEvent } from "./events.ts";
import type { DeathCause, Item, OrdersDecision } from "./types.ts";

/** The phases of a day (HG1-DAY-1), in order. Talk is skipped on day 1 unless the config asks for it. */
export const PHASES = ["morning", "talk", "orders", "resolution", "night"] as const;
export type PhaseId = (typeof PHASES)[number];

export interface TributeState {
  readonly id: SeatId;
  readonly name: string;
  readonly alive: boolean;
  readonly hex: string;
  /** HG1-SLOT-1: its slot on that hex, 0 = centre, 1–6 = ring (slots.ts). */
  readonly slot: number;
  readonly startHex: string;
  readonly hearts: number;
  readonly food: number;
  readonly items: readonly Item[];
  readonly kills: number;
  readonly damageDealt: number;
  readonly death: { readonly day: number; readonly cause: DeathCause; readonly killer: SeatId | null } | null;
}

export interface SectorState {
  readonly status: "open" | "closing" | "closed";
  /** The innermost ring closed so far: every hex of the sector at this ring or further out is closed. */
  readonly front: number | null;
  readonly closedNight: number | null;
}

export interface Trap {
  readonly id: string;
  readonly hex: string;
  readonly setter: SeatId;
}

/** What happened to whom today; cleared each morning. */
export interface DayFlags {
  readonly startHearts: Readonly<Record<SeatId, number>>;
  readonly moved: Readonly<Record<SeatId, boolean>>;
  readonly trapped: Readonly<Record<SeatId, boolean>>;
  readonly spyglass: Readonly<Record<SeatId, boolean>>;
  /** revealed[tribute] = the tributes it has revealed itself to today by speaking. */
  readonly revealed: Readonly<Record<SeatId, readonly SeatId[]>>;
}

/** Hunger Games v1 state. Only `apply` builds it, from events (ADR 3). */
export interface HungerGamesState {
  readonly seats: readonly Seat[];
  /** Set by `arena_opened`, the first event of setup. */
  readonly config: HungerGamesConfig | null;
  readonly day: number;
  readonly phase: PhaseId | "setup";
  readonly tributes: Readonly<Record<SeatId, TributeState>>;
  /** Seat order: the order every "for each tribute" runs in. */
  readonly order: readonly SeatId[];
  /** Hidden stocks by place: "Cornucopia" or a landmark hex's key. */
  readonly stocks: Readonly<Record<string, readonly Item[]>>;
  /** Pods on the ground, by hex. */
  readonly piles: Readonly<Record<string, readonly Item[]>>;
  readonly traps: readonly Trap[];
  /**
   * What each setter believes about its own traps: every trap it set, minus the ones it sprang itself.
   * It never learns that another tribute sprang one, so that trap stays on its list.
   */
  readonly ownTraps: Readonly<Record<SeatId, readonly { readonly id: string; readonly hex: string; readonly day: number }[]>>;
  readonly sectors: Readonly<Record<SectorId, SectorState>>;
  readonly feastRestockDay: number | null;
  /** Consecutive days each tribute has ended at the same place. */
  readonly camp: Readonly<Record<SeatId, { readonly place: string; readonly count: number }>>;
  /** Places with muttations; level = damage dealt on the last muttation night (0 = only stirring). */
  readonly muttations: Readonly<Record<string, { readonly label: string; readonly level: number; readonly since: number }>>;
  readonly lastDeathDay: number;
  readonly diedToday: readonly SeatId[];
  readonly flags: DayFlags;
  /** Today's orders, by tribute. */
  readonly orders: Readonly<Record<SeatId, OrdersDecision>>;
  /** Tributes who ordered an attack in the latest resolution (for the sponsor parachute). */
  readonly attackers: readonly SeatId[];
  /** Tributes who killed by attack in the latest resolution, first killer first. */
  readonly killers: readonly SeatId[];
  /** Every night sky shown so far. */
  readonly sky: readonly { readonly day: number; readonly faces: readonly SeatId[] }[];
  readonly over: { readonly ending: GameEnding; readonly winner: SeatId | null; readonly reason: string } | null;
  readonly nextTrapId: number;
  readonly nextItemId: number;
}

export function emptyFlags(): DayFlags {
  return { startHearts: {}, moved: {}, trapped: {}, spyglass: {}, revealed: {} };
}

export function initialState(seats: readonly Seat[]): HungerGamesState {
  return {
    seats: [...seats],
    config: null,
    day: 0,
    phase: "setup",
    tributes: {},
    order: seats.map((s) => s.seatId),
    stocks: {},
    piles: {},
    traps: [],
    ownTraps: {},
    sectors: Object.fromEntries(SECTORS.map((id) => [id, { status: "open", front: null, closedNight: null }])) as Record<SectorId, SectorState>,
    feastRestockDay: null,
    camp: {},
    muttations: {},
    lastDeathDay: 0,
    diedToday: [],
    flags: emptyFlags(),
    orders: {},
    attackers: [],
    killers: [],
    sky: [],
    over: null,
    nextTrapId: 1,
    nextItemId: 1,
  };
}

/** The config, once setup has opened the arena. */
export function configOf(s: HungerGamesState): HungerGamesConfig {
  if (!s.config) throw new Error("the arena is not open yet");
  return s.config;
}

export function tribute(s: HungerGamesState, id: SeatId): TributeState {
  const t = s.tributes[id];
  if (!t) throw new Error(`unknown tribute ${id}`);
  return t;
}

/** The living tributes, in seat order. */
export function alive(s: HungerGamesState): TributeState[] {
  return s.order.map((id) => tribute(s, id)).filter((t) => t.alive);
}

const without = (items: readonly Item[], id: string): Item[] => {
  if (!items.some((i) => i.id === id)) throw new Error(`item ${id} not found`);
  return items.filter((i) => i.id !== id);
};

export function apply(state: HungerGamesState, envelope: EventEnvelope<EpisodeEvent<HungerGamesEvent>>): HungerGamesState {
  const event = envelope.event;
  const day = envelope.at.round;
  let s = state;
  const set = (patch: Partial<HungerGamesState>) => {
    s = { ...s, ...patch };
  };
  const change = (id: SeatId, patch: Partial<TributeState> | ((t: TributeState) => Partial<TributeState>)) => {
    const t = tribute(s, id);
    set({ tributes: { ...s.tributes, [id]: { ...t, ...(typeof patch === "function" ? patch(t) : patch) } } });
  };
  const addPile = (hex: string, items: readonly Item[]) => {
    if (items.length) set({ piles: { ...s.piles, [hex]: [...(s.piles[hex] ?? []), ...items] } });
  };
  const flag = <K extends keyof DayFlags>(name: K, value: DayFlags[K]) => set({ flags: { ...s.flags, [name]: value } });

  switch (event.type) {
    case "phase_started": {
      const phase = event.phase as PhaseId;
      if (event.round !== s.day) {
        // A new day: yesterday's flags, deaths and orders are cleared, and every living tribute's hearts noted.
        set({
          day: event.round,
          diedToday: [],
          orders: {},
          flags: { ...emptyFlags(), startHearts: Object.fromEntries(alive(s).map((t) => [t.id, t.hearts])) },
        });
      }
      if (phase === "resolution") {
        // Who attacks and who kills today, for the scavenge and tomorrow's sponsor parachute.
        const attackers = alive(s)
          .filter((t) => s.orders[t.id]?.action.startsWith("attack:"))
          .map((t) => t.id);
        set({ attackers, killers: [] });
      }
      set({ phase });
      break;
    }
    case "arena_opened":
      set({
        config: event.config,
        tributes: Object.fromEntries(
          s.seats.map((seat) => [
            seat.seatId,
            {
              id: seat.seatId,
              name: seat.displayName,
              alive: true,
              hex: "",
              slot: 0,
              startHex: "",
              hearts: event.config.startHearts,
              food: event.config.startFood,
              items: [],
              kills: 0,
              damageDealt: 0,
              death: null,
            } satisfies TributeState,
          ]),
        ),
      });
      break;
    case "placed":
      change(event.tribute, { hex: event.hex, slot: event.slot, startHex: event.hex });
      break;
    case "stock_seeded":
      set({ stocks: { ...s.stocks, [event.place]: [...event.items] }, nextItemId: s.nextItemId + event.items.length });
      break;
    case "pile_added":
      addPile(event.hex, event.items);
      set({ nextItemId: s.nextItemId + event.items.length });
      break;
    case "cornucopia_restocked":
      set({
        stocks: { ...s.stocks, Cornucopia: [...(s.stocks["Cornucopia"] ?? []), ...event.items] },
        nextItemId: s.nextItemId + event.items.length,
        feastRestockDay: null,
      });
      break;
    case "parachute_opened":
      set({ nextItemId: s.nextItemId + 1 });
      change(event.tribute, (t) => ({ food: event.foodAfter, items: event.disposition === "kept" ? [...t.items, event.item] : t.items }));
      break;
    case "revealed": {
      const list = s.flags.revealed[event.tribute] ?? [];
      flag("revealed", { ...s.flags.revealed, [event.tribute]: [...list, ...event.to.filter((id) => !list.includes(id))] });
      break;
    }
    case "orders_submitted":
      set({ orders: { ...s.orders, [event.tribute]: { move: event.move, action: event.action, itemUses: event.itemUses } } });
      break;
    case "item_used":
      change(event.tribute, (t) => ({ items: without(t.items, event.item.id), food: event.foodAfter, hearts: event.heartsAfter }));
      break;
    case "trap_set": {
      const id = `trap${s.nextTrapId}`;
      change(event.tribute, (t) => ({ items: without(t.items, event.item.id) }));
      set({
        traps: [...s.traps, { id, hex: event.hex, setter: event.tribute }],
        ownTraps: { ...s.ownTraps, [event.tribute]: [...(s.ownTraps[event.tribute] ?? []), { id, hex: event.hex, day }] },
        nextTrapId: s.nextTrapId + 1,
      });
      break;
    }
    case "spyglass_used":
      change(event.tribute, (t) => ({ items: without(t.items, event.item.id) }));
      flag("spyglass", { ...s.flags.spyglass, [event.tribute]: true });
      break;
    case "item_given":
      change(event.from, (t) => ({ items: without(t.items, event.item.id) }));
      change(event.to, (t) => ({ items: [...t.items, event.item] }));
      break;
    case "item_dropped":
      change(event.tribute, (t) => ({ items: without(t.items, event.item.id) }));
      addPile(event.hex, [event.item]);
      break;
    case "moved":
      change(event.tribute, { hex: event.to, slot: event.slot });
      flag("moved", { ...s.flags.moved, [event.tribute]: true });
      break;
    case "trap_sprung": {
      const ownTraps =
        event.victim === event.setter
          ? // The setter crosses a trap off its own list only when it was the one caught.
            { ...s.ownTraps, [event.setter]: (s.ownTraps[event.setter] ?? []).filter((x) => x.id !== event.trapId) }
          : s.ownTraps;
      set({ traps: s.traps.filter((x) => x.id !== event.trapId), ownTraps });
      break;
    }
    case "trap_triggered":
      change(event.victim, { hearts: event.heartsAfter });
      flag("trapped", { ...s.flags.trapped, [event.victim]: true });
      break;
    case "strike":
      if (event.outcome === "hit") change(event.attacker, (t) => ({ damageDealt: t.damageDealt + event.damage }));
      break;
    case "struck":
      change(event.tribute, { hearts: event.heartsAfter });
      break;
    case "died":
      // Only an attack death has a killer.
      change(event.tribute, { alive: false, hearts: 0 });
      if (event.killer) change(event.killer, (t) => ({ kills: t.kills + 1 }));
      set({
        lastDeathDay: day,
        diedToday: [...s.diedToday, event.tribute],
        killers: event.killer && !s.killers.includes(event.killer) ? [...s.killers, event.killer] : s.killers,
      });
      break;
    case "death_cause":
      change(event.tribute, { death: { day, cause: event.cause, killer: event.killer } });
      break;
    case "pod_taken": {
      change(event.victim, (t) => ({ items: without(t.items, event.item.id) }));
      const dropped = event.dropped;
      change(event.killer, (t) => ({
        items: [...(dropped ? without(t.items, dropped.id) : t.items), ...(event.disposition === "kept" ? [event.item] : [])],
      }));
      if (dropped) addPile(event.hex, [dropped]);
      break;
    }
    case "pod_used":
      change(event.tribute, { food: event.foodAfter, hearts: event.heartsAfter });
      break;
    case "items_dropped":
      change(event.tribute, (t) => ({ items: t.items.filter((i) => !event.items.some((x) => x.id === i.id)) }));
      addPile(event.hex, event.items);
      break;
    case "drew": {
      if (event.source === "pile") {
        const rest = without(s.piles[event.hex] ?? [], event.item.id);
        const piles = { ...s.piles, [event.hex]: rest };
        if (!rest.length) delete piles[event.hex];
        set({ piles });
      } else {
        set({ stocks: { ...s.stocks, [event.place]: without(s.stocks[event.place] ?? [], event.item.id) } });
      }
      // A pod drawn with no free slot goes back on the hex's pile.
      if (event.disposition === "left") addPile(event.hex, [event.item]);
      change(event.tribute, (t) => ({
        items: event.disposition === "kept" ? [...t.items, event.item] : t.items,
        food: event.foodAfter,
        hearts: event.heartsAfter,
      }));
      break;
    }
    case "healed":
    case "damaged":
      change(event.tribute, { hearts: event.heartsAfter });
      break;
    case "hunger":
      change(event.tribute, { food: event.foodAfter, hearts: event.heartsAfter });
      break;
    case "camp_count":
      set({ camp: { ...s.camp, [event.tribute]: { place: event.place, count: event.count } } });
      break;
    case "hexes_closed":
      set({ sectors: { ...s.sectors, [event.sector]: { ...s.sectors[event.sector], status: "closing", front: event.ring } } });
      break;
    case "sector_closed":
      set({ sectors: { ...s.sectors, [event.sector]: { status: "closed", front: 1, closedNight: day } } });
      break;
    case "feast_announced":
      set({ feastRestockDay: event.restockDay });
      break;
    case "muttations_stir":
      set({ muttations: { ...s.muttations, [event.place]: { label: event.label, level: 0, since: day } } });
      break;
    case "muttations_attack": {
      const m = s.muttations[event.place];
      if (m) set({ muttations: { ...s.muttations, [event.place]: { ...m, level: event.damage } } });
      break;
    }
    case "muttations_leave": {
      const muttations = { ...s.muttations };
      delete muttations[event.place];
      set({ muttations });
      break;
    }
    case "night_sky":
      set({ sky: [...s.sky, { day, faces: event.faces }] });
      break;
    case "revived":
      change(event.tribute, { alive: true, hearts: event.heartsAfter, death: null });
      set({ diedToday: s.diedToday.filter((id) => id !== event.tribute) });
      break;
    case "game_over":
      set({ over: { ending: event.ending, winner: event.winner, reason: event.reason } });
      break;
    default:
      break; // events that only record (talk, briefings, notes, sightings, core and floor events)
  }
  return s;
}
