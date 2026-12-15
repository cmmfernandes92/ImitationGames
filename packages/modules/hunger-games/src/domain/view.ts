import type { SeatId } from "@ig/core/domain";
import { sightRange, visibleHexes, visibleTributes } from "./arena.ts";
import { SECTORS, SECTOR_NAMES, campPlace, distance, type Board } from "./board.ts";
import type { TributeView } from "./briefing.ts";
import { describeHex } from "./legal.ts";
import { configOf, tribute, type HungerGamesState } from "./state.ts";

/** What one tribute knows right now (rules section 3), for its briefing. Reads the whole state and keeps only what that tribute may know. */
export function tributeView(s: HungerGamesState, board: Board, id: SeatId): TributeView {
  const config = configOf(s);
  const t = tribute(s, id);
  const shown = new Set(s.sky.flatMap((n) => n.faces));
  const hexes = visibleHexes(s, board, t);
  const camp = s.camp[id];
  return {
    me: {
      id,
      name: t.name,
      hearts: t.hearts,
      food: t.food,
      items: [...t.items],
      hex: t.hex,
      slot: t.slot,
      kills: t.kills,
      damageDealt: t.damageDealt,
      campDays: camp && camp.place === campPlace(board, t.hex) ? camp.count : 0,
      traps: (s.ownTraps[id] ?? []).map((x) => ({ hex: x.hex, where: describeHex(s, board, x.hex), day: x.day })),
    },
    day: s.day,
    here: describeHex(s, board, t.hex),
    sightRange: sightRange(s, board, t),
    visibleHexes: hexes,
    seen: visibleTributes(s, board, t).map((o) => ({
      id: o.id,
      name: o.name,
      hex: o.hex,
      slot: o.slot,
      where: describeHex(s, board, o.hex),
      sameHex: o.hex === t.hex,
      distance: distance(t.hex, o.hex),
      ...(config.heartsInSight ? { hearts: o.hearts } : {}),
    })),
    // Piles are known only on hexes in sight.
    piles: hexes.filter((h) => (s.piles[h]?.length ?? 0) > 0).map((h) => ({ hex: h, where: describeHex(s, board, h), count: s.piles[h]?.length ?? 0 })),
    public: {
      sectors: SECTORS.map((sid) => ({ id: sid, name: SECTOR_NAMES[sid], status: s.sectors[sid].status, front: s.sectors[sid].front })),
      feastRestockDay: s.feastRestockDay,
      muttations: Object.entries(s.muttations).map(([place, m]) => ({ place, label: m.label, level: m.level })),
      sky: s.sky.map((n) => ({ day: n.day, faces: n.faces.map((f) => s.tributes[f]?.name ?? f) })),
      loot: Object.entries(s.stocks).map(([place, items]) => ({ place, where: board.cells.has(place) ? describeHex(s, board, place) : place, count: items.length })),
      notInSky: s.order.filter((x) => !shown.has(x)).map((x) => tribute(s, x).name),
    },
  };
}
