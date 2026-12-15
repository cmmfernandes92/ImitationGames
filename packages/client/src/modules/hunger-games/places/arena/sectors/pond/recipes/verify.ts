import type * as THREE from "three";
import type { SectorFrame } from "../../../../../board/recipes/sector-frame.ts";
import type { MergedPlotBin } from "../../../../../board/recipes/sector-plots.ts";
import { POND_MATERIAL_NAMES, type PondMaterialKey } from "./config.ts";
import type { PondPlacement } from "./placement.ts";

/**
 * Post-build geometry audit checking merged plot bins for sector trespass and slot clear-disc encroachment.
 */

/** Audits merged major/minor plot bins and logs warnings on sector overflow or slot clear-disc intrusion. */
export function verifyPondBins({ F, bins, place }: {
  readonly F: SectorFrame;
  readonly bins: readonly MergedPlotBin<PondMaterialKey>[];
  readonly place: PondPlacement;
}): void {
  const { HEAD, column, shelves, inSector, onBoard } = place;
  const SPARSE = 26;
  const tally = new Map<string, { low: number; wood: number; over: number }>();
  let abroad = 0;
  let where: string | null = null;
  const hexByKey = new Map(F.hexes.map((h) => [h.key, h]));
  for (const bin of bins) {
    const h = hexByKey.get(bin.hex)!;
    const spots = shelves.filter((s) => s.hex === h);
    const p = bin.geometry.attributes.position as THREE.BufferAttribute;
    const soft = bin.material === "leaf" || bin.material === "pad";
    const flat = bin.material === "fallen";
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const z = p.getZ(i);
      if (!inSector(x, z) && onBoard(x, z)) {
        abroad++;
        where = `${POND_MATERIAL_NAMES[bin.material]} of ${h.key}, at ${x.toFixed(1)}, ${z.toFixed(1)}`;
      }
      if (bin.group !== "fixed") continue;
      for (const s of spots) {
        const q = (x - s.x) ** 2 + (z - s.z) ** 2;
        if (q > column) continue;
        const up = p.getY(i) - s.y;
        let t = tally.get(s.name);
        if (!t) {
          t = { low: 0, wood: 0, over: 0 };
          tally.set(s.name, t);
        }
        if (flat) { if (h.role !== "landmark") t.low++; }
        else if (!soft) { if (up < 2.2 && up > -0.02) t.wood++; }
        else if (up < HEAD) t.low++;
        else if (q < 0.42 * 0.42) t.over++;
      }
    }
  }
  if (abroad) console.warn(`pond: ${abroad} points of what stands here are over another sector's ground (one: ${where})`);
  for (const [name, t] of tally) {
    if (t.wood) console.warn(`pond: wood or rock that stays stands in the clear disc of ${name} (${t.wood} points of it)`);
    if (t.low) console.warn(`pond: leaves that stay lie or hang in the clear disc of ${name} below an orb's head (${t.low} points of them)`);
    if (t.over > SPARSE) console.warn(`pond: leaves hang thick over the middle of ${name} (${t.over} points of them)`);
  }
}
