import { lerp } from "../../../../../../../stage/kit/land/recipes/noise.ts";
import type { SectorFrame } from "../../../../../board/recipes/sector-frame.ts";

/**
 * Arena-rule verification for the mountains sector heightfield, slots, pods, seams, and cliff edges.
 */

/** Checks mountains terrain invariants and returns any warning messages. */
export function checkMountainsLand(params: {
  readonly frame: SectorFrame;
  readonly clear: number;
  readonly height: (x: number, z: number) => number;
}): string[] {
  const { frame, clear, height } = params;
  const { S, hexAt } = frame;
  const { RIM, FOREIGN, OPEN, STONE } = frame.edges;
  const said: string[] = [];
  const at = (x: number, z: number): string => `${x.toFixed(1)}, ${z.toFixed(1)}`;
  for (const s of frame.spots) {
    if (s.hex.role === "inner") continue;
    let low = Infinity;
    let high = -Infinity;
    for (let i = 0; i < 8; i++) {
      const h = height(s.x + Math.cos(i * 0.785) * clear * 0.97, s.z + Math.sin(i * 0.785) * clear * 0.97);
      low = Math.min(low, h);
      high = Math.max(high, h);
    }
    const mid = height(s.x, s.z);
    if (Math.max(high, mid) - Math.min(low, mid) > 0.25) {
      said.push(`the ground under slot ${s.slot} of ${s.hex.key} is not level (${(Math.max(high, mid) - Math.min(low, mid)).toFixed(2)} m across its clear disc)`);
    }
  }
  for (const p of frame.pods) {
    const lean = Math.abs(height(p.x + 0.3, p.z) - height(p.x - 0.3, p.z)) + Math.abs(height(p.x, p.z + 0.3) - height(p.x, p.z - 0.3));
    if (lean > 0.3) said.push(`a pod could not stand at the corner at ${at(p.x, p.z)} (the ground leans ${lean.toFixed(2)} m across it)`);
  }
  for (const [name, segs] of [["a line shared with another sector", FOREIGN], ["the landmark's open side", OPEN], ["the stone's line", STONE], ["the arena's rim", RIM]] as const) {
    let worst = 0;
    for (const s of segs) for (let t = 0; t <= 1.0001; t += 0.05) worst = Math.max(worst, Math.abs(height(lerp(s[0], s[2], t), lerp(s[1], s[3], t))));
    if (worst > 1e-4) said.push(`the ground is at ${worst.toFixed(3)} on ${name}`);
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
  if (cliff > 0.75 && where) said.push(`the ground stands ${cliff.toFixed(2)} m only 0.6 m from another sector's line, at ${at(where[0], where[1])}`);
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
    if (most > 0.08) said.push(`hex ${h.key} (${h.role}) is not level: its ground reaches ${most.toFixed(2)} m`);
  }
  return said;
}
