import { lerp } from "../../../../../../../stage/kit/land/recipes/noise.ts";
import type { SectorFrame } from "../../../../../board/recipes/sector-frame.ts";

/**
 * Arena-rule validation for the ruins sector heightfield (slot discs, pods, boundaries, flatness).
 */

/** Validates the ruins terrain heightfield against arena placement and seam rules. */
export function checkRuinsLand(
  frame: SectorFrame,
  height: (x: number, z: number) => number,
  clear: number,
): string[] {
  const { S, hexAt } = frame;
  const { RIM, FOREIGN, OPEN, STONE } = frame.edges;
  const out: string[] = [];
  const at = (x: number, z: number): string => `${x.toFixed(1)}, ${z.toFixed(1)}`;
  for (const s of frame.spots) {
    if (s.hex.role === "inner") continue;
    let low = height(s.x, s.z);
    let high = low;
    for (const rr of [0.5, 0.97]) {
      for (let i = 0; i < 12; i++) {
        const h = height(s.x + Math.cos(i * 0.5236) * clear * rr, s.z + Math.sin(i * 0.5236) * clear * rr);
        low = Math.min(low, h);
        high = Math.max(high, h);
      }
    }
    if (high - low > 0.12) out.push(`the ground under slot ${s.slot} of ${s.hex.key} (${s.hex.name}.S${s.slot}) is not level (${(high - low).toFixed(2)} m across its clear disc)`);
  }
  for (const p of frame.pods) {
    let low = Infinity;
    let high = -Infinity;
    for (let i = 0; i < 8; i++) {
      const h = height(p.x + Math.cos(i * 0.785) * 0.3, p.z + Math.sin(i * 0.785) * 0.3);
      low = Math.min(low, h);
      high = Math.max(high, h);
    }
    if (high - low > 0.2) out.push(`a pod could not stand at the corner at ${at(p.x, p.z)} of ${p.hex.name} (the ground falls ${(high - low).toFixed(2)} m across it)`);
  }
  for (const [name, segs] of [["a line shared with another sector", FOREIGN], ["the landmark's open side", OPEN], ["the stone's line", STONE], ["the arena's rim", RIM]] as const) {
    let worst = 0;
    for (const s of segs) for (let t = 0; t <= 1.0001; t += 0.05) worst = Math.max(worst, Math.abs(height(lerp(s[0], s[2], t), lerp(s[1], s[3], t))));
    if (worst > 1e-4) out.push(`the ground is at ${worst.toFixed(3)} on ${name}`);
  }
  let cliff = 0;
  let where: [number, number] | null = null;
  for (const s of FOREIGN) {
    for (let t = 0.02; t < 1; t += 0.04) {
      const x = lerp(s[0], s[2], t);
      const z = lerp(s[1], s[3], t);
      const len = Math.hypot(s[2] - s[0], s[3] - s[1]);
      const px = -(s[3] - s[1]) / len;
      const pz = (s[2] - s[0]) / len;
      for (const side of [-1, 1]) {
        const h = height(x + px * 0.6 * side, z + pz * 0.6 * side);
        if (h > cliff) {
          cliff = h;
          where = [x, z];
        }
      }
    }
  }
  if (cliff > 0.4 && where) out.push(`the ground stands ${cliff.toFixed(2)} m only 0.6 m from another sector's line, at ${at(where[0], where[1])}`);
  for (const h of frame.hexes) {
    if (h.role === "landmark") continue;
    let most = 0;
    for (let i = 0; i < 400; i++) {
      const a = i * 2.39996;
      const d = S * Math.sqrt(i / 400);
      const x = h.c[0] + Math.cos(a) * d;
      const z = h.c[1] + Math.sin(a) * d;
      if (hexAt(x, z) === h) most = Math.max(most, Math.abs(height(x, z)));
    }
    if (most > 0.08) out.push(`hex ${h.key} (${h.role}) is not level: its ground reaches ${most.toFixed(2)} m`);
  }
  return out;
}
