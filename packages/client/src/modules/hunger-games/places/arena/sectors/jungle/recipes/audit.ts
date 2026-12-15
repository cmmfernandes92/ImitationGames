import type * as THREE from "three";
import type { SectorFrame } from "../../../../../board/recipes/sector-frame.ts";
import type { MergedPlotBin } from "../../../../../board/recipes/sector-plots.ts";
import type { JungleMaterialKey } from "./config.ts";
import { HEAD, type JunglePlacement } from "./placement.ts";

/**
 * Post-build plot audit verifying clear discs, sector boundaries, and non-landmark wood heights.
 */

/** Audits merged sector plot bins against clear-disc, boundary, and wood-height rules. */
export function auditJungleBins(
  F: SectorFrame,
  bins: readonly MergedPlotBin<JungleMaterialKey>[],
  place: JunglePlacement,
): void {
  const SPARSE = 26;
  const tally = new Map<string, { low: number; wood: number; over: number }>();
  let abroad = 0;
  const hexByKey = new Map(F.hexes.map((h) => [h.key, h]));

  for (const bin of bins) {
    const h = hexByKey.get(bin.hex)!;
    const spots = place.shelves.filter((s) => s.hex === h);
    const p = bin.geometry.attributes.position as THREE.BufferAttribute;
    const soft = bin.material === "leaf" || bin.material === "lantern";
    const flatMat = bin.material === "fallen";
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const z = p.getZ(i);
      if (!place.inSector(x, z) && place.onBoard(x, z)) abroad++;
      if (bin.group !== "fixed") continue;
      for (const s of spots) {
        const q = (x - s.x) ** 2 + (z - s.z) ** 2;
        if (q > place.column) continue;
        const up = p.getY(i) - s.y;
        let t = tally.get(s.name);
        if (!t) {
          t = { low: 0, wood: 0, over: 0 };
          tally.set(s.name, t);
        }
        if (flatMat) { if (h.role !== "landmark") t.low++; }
        else if (!soft) { if (up < 2.2) t.wood++; }
        else if (up < HEAD) t.low++;
        else if (q < 0.42 * 0.42) t.over++;
      }
    }
  }
  if (abroad) console.warn(`jungle: ${abroad} points of what grows here are over another sector's ground`);
  for (const bin of bins) {
    const h = hexByKey.get(bin.hex)!;
    if (h.role === "landmark" || bin.material !== "bark") continue;
    const p = bin.geometry.attributes.position as THREE.BufferAttribute;
    let top = -Infinity;
    for (let i = 0; i < p.count; i++) top = Math.max(top, p.getY(i));
    if (top > 4) console.warn(`jungle: wood stands ${top.toFixed(1)} m tall on the ${h.role} hex ${h.key}`);
  }
  for (const [name, t] of tally) {
    if (t.wood) console.warn(`jungle: wood or rock that stays stands in the clear disc of ${name} (${t.wood} points of it)`);
    if (t.low) console.warn(`jungle: leaves that stay lie or hang in the clear disc of ${name} below an orb's head (${t.low} points of them)`);
    if (t.over > SPARSE) console.warn(`jungle: leaves hang thick over the middle of ${name} (${t.over} points of them)`);
  }
}
