import { lerp } from "../../../../../../../stage/kit/land/recipes/noise.ts";
import type { SectorFrame } from "../../../../../board/recipes/sector-frame.ts";
import type { SinterSlot } from "./sinter.ts";
import type { LagoonSample } from "./types.ts";

/**
 * Arena-rule verification for the lagoon sector heightfield, slots, pods, seams, and shorelines.
 */

/** Checks lagoon terrain invariants and returns any warning messages. */
export function checkLagoonLand(params: {
  readonly frame: SectorFrame;
  readonly clear: number;
  readonly slots: readonly SinterSlot[];
  readonly sample: (x: number, z: number) => LagoonSample;
  readonly height: (x: number, z: number) => number;
}): string[] {
  const { frame, clear, slots, sample, height } = params;
  const { S, away, hexAt } = frame;
  const { RIM, FOREIGN, OPEN, STONE } = frame.edges;
  const said: string[] = [];
  const at = (x: number, z: number): string => `${x.toFixed(1)}, ${z.toFixed(1)}`;
  for (const s of slots) if (s.cut != null) said.push(`the shelf under slot ${s.slot} of ${s.hex.key} was said ${s.cut} steps high, and the rim's wall lets it stand ${s.step}`);
  for (const s of frame.spots) {
    if (s.hex.role === "inner") continue;
    let low = Infinity;
    let high = -Infinity;
    let wet = 0;
    let cone = 0;
    let mouth = 0;
    for (let ring = 0; ring <= 3; ring++) {
      for (let i = 0; i < (ring ? 12 : 1); i++) {
        const r = (clear * 0.97 * ring) / 3;
        const a = i * 0.5236 + ring;
        const q = sample(s.x + Math.cos(a) * r, s.z + Math.sin(a) * r);
        const standVal = q.pool >= 0 && q.depth > 0 ? q.level : q.y;
        low = Math.min(low, standVal);
        high = Math.max(high, standVal);
        wet = Math.max(wet, q.depth);
        cone = Math.max(cone, q.rise);
        mouth = Math.max(mouth, q.mouth);
      }
    }
    if (high - low > 0.25) said.push(`the ground under slot ${s.slot} of ${s.hex.key} is not level (${(high - low).toFixed(2)} m across its clear disc)`);
    if (wet > 0.31) said.push(`the water under slot ${s.slot} of ${s.hex.key} is ${wet.toFixed(2)} m deep`);
    if (cone > 0.04 || mouth > 0.02) said.push(`a vent reaches into the clear disc of slot ${s.slot} of ${s.hex.key} (it stands ${cone.toFixed(2)} m there)`);
  }
  for (const p of frame.pods) {
    const lean = Math.abs(height(p.x + 0.3, p.z) - height(p.x - 0.3, p.z)) + Math.abs(height(p.x, p.z + 0.3) - height(p.x, p.z - 0.3));
    if (lean > 0.3) said.push(`a pod could not stand at the corner at ${at(p.x, p.z)} (the ground leans ${lean.toFixed(2)} m across it)`);
    for (let i = 0; i < 7; i++) {
      const a = i * 1.0472;
      const r = i ? 0.3 : 0;
      const q = sample(p.x + Math.cos(a) * r, p.z + Math.sin(a) * r);
      if (q.depth > 0.005 || q.rise > 0.1) {
        said.push(`a pod could not stand at the corner at ${at(p.x, p.z)} (${q.depth > 0.005 ? "it is wet" : "a vent stands there"})`);
        break;
      }
    }
  }
  for (const [name, segs] of [["a line shared with another sector", FOREIGN], ["the stone's line", STONE], ["the arena's rim", RIM]] as const) {
    let worst = 0;
    for (const s of segs) for (let t = 0; t <= 1.0001; t += 0.05) worst = Math.max(worst, Math.abs(height(lerp(s[0], s[2], t), lerp(s[1], s[3], t))));
    if (worst > 1e-4) said.push(`the ground is at ${worst.toFixed(3)} on ${name}`);
  }
  {
    let worst = 0;
    for (const s of OPEN) for (let t = 0; t <= 1.0001; t += 0.05) worst = Math.max(worst, Math.abs(height(lerp(s[0], s[2], t), lerp(s[1], s[3], t))));
    if (worst > 0.08) said.push(`the ground is at ${worst.toFixed(2)} on the landmark's open side`);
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
        const h = Math.abs(height(x + px * 0.6 * side, z + pz * 0.6 * side));
        if (h > cliff) {
          cliff = h;
          where = [x, z];
        }
      }
    }
  }
  if (cliff > 0.3 && where) said.push(`the ground stands ${cliff.toFixed(2)} m only 0.6 m from another sector's line, at ${at(where[0], where[1])}`);
  let wetLine = Infinity;
  let wetRim = Infinity;
  let wetOpen = Infinity;
  for (const h of frame.role("landmark")) {
    for (let i = 0; i < 2400; i++) {
      const a = i * 2.39996;
      const d = S * Math.sqrt(i / 2400);
      const x = h.c[0] + Math.cos(a) * d;
      const z = h.c[1] + Math.sin(a) * d;
      if (hexAt(x, z) !== h || sample(x, z).depth <= 0) continue;
      wetLine = Math.min(wetLine, away(FOREIGN, x, z));
      wetRim = Math.min(wetRim, away(RIM, x, z));
      wetOpen = Math.min(wetOpen, away(OPEN, x, z));
    }
  }
  if (wetLine < 1.0) said.push(`water comes within ${wetLine.toFixed(2)} m of another sector's line`);
  if (wetRim < 0.8) said.push(`water comes within ${wetRim.toFixed(2)} m of the arena's rim`);
  if (wetOpen < 0.8) said.push(`water comes within ${wetOpen.toFixed(2)} m of the landmark's open side`);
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
