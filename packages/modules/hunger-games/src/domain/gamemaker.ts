import type { SeatId } from "@ig/core/domain";
import { SECTORS, cell, distance, type Board } from "./board.ts";
import type { SectorId } from "./config.ts";
import { alive, configOf, type HungerGamesState, type TributeState } from "./state.ts";

/**
 * HG1-NIGHT-4: which open sector a closure leans toward: the sector of the living tribute furthest
 * from every other living tribute. Only tributes in open sectors count (the Cornucopia never closes;
 * a closing sector is already closing); ties all get the lean; nobody counts as alone while another
 * tribute is within one hex, and then every open sector weighs the same.
 */
export function closureWeights(s: HungerGamesState, board: Board): { pool: { item: SectorId; weight: number }[]; loners: TributeState[]; gap: number } {
  const living = alive(s);
  const open = SECTORS.filter((sid) => s.sectors[sid].status === "open");
  const sectorOf = (t: TributeState) => cell(board, t.hex).sector;
  const gapOf = (t: TributeState) => Math.min(...living.filter((o) => o.id !== t.id).map((o) => distance(t.hex, o.hex)));
  const candidates = living
    .filter((t) => {
      const sector = sectorOf(t);
      return living.length > 1 && sector !== null && open.includes(sector);
    })
    .map((t) => ({ t, gap: gapOf(t) }));
  const gap = Math.max(0, ...candidates.map((c) => c.gap));
  const loners = gap >= 2 ? candidates.filter((c) => c.gap === gap).map((c) => c.t) : [];
  const leaning = new Set(loners.map(sectorOf));
  const lean = configOf(s).gamemaker.isolationWeight;
  return { pool: open.map((sid) => ({ item: sid, weight: 1 + (leaning.has(sid) ? lean : 0) })), loners, gap };
}

/** HG1-NIGHT-1: the campers at a place: tributes that have ended enough days in a row there. */
export function campersAt(s: HungerGamesState, place: string): TributeState[] {
  const n = configOf(s).gamemaker.campThreshold;
  return alive(s).filter((t) => {
    const camp = s.camp[t.id];
    return camp?.place === place && camp.count >= n;
  });
}

/** HG1-NIGHT-7: once every sector is closing or closed, the Cornucopia is the final room and gets no muttations. */
export function finalRoom(s: HungerGamesState, place: string): boolean {
  return place === "Cornucopia" && SECTORS.every((sid) => s.sectors[sid].status !== "open");
}

/** HG1-END-2: who survives when everyone left would die together: most kills, then most damage dealt, then the pick of the RNG (`pick`). */
export function tieRule(
  s: HungerGamesState,
  candidates: readonly SeatId[],
  pick: (pool: readonly TributeState[]) => TributeState,
): { winner: SeatId; why: string } {
  const ts = candidates.map((id) => {
    const t = s.tributes[id];
    if (!t) throw new Error(`unknown tribute ${id}`);
    return t;
  });
  const maxKills = Math.max(...ts.map((t) => t.kills));
  let pool = ts.filter((t) => t.kills === maxKills);
  const only = pool[0];
  if (pool.length === 1 && only) return { winner: only.id, why: `most kills: ${maxKills}` };
  const maxDamage = Math.max(...pool.map((t) => t.damageDealt));
  pool = pool.filter((t) => t.damageDealt === maxDamage);
  const top = pool[0];
  if (pool.length === 1 && top) return { winner: top.id, why: `kills tied at ${maxKills}; most damage dealt: ${maxDamage}` };
  return { winner: pick(pool).id, why: `kills tied at ${maxKills}, damage tied at ${maxDamage}; chosen at random` };
}
