import { lerp } from "../../../../../../../stage/kit/land/recipes/noise.ts";
import type { SectorFrame } from "../../../../../board/recipes/sector-frame.ts";
import type { JungleCreekData, JungleLie, JunglePodState, JunglePuddleState, JungleSlotState } from "./land-types.ts";

/**
 * Arena-rule validation for jungle terrain flatness, boundaries, creek clearances, and puddles.
 */

/** Inputs required to validate jungle land constraints. */
export interface JungleLandCheckInput {
  readonly frame: SectorFrame;
  readonly creekCfg: JungleLie["creek"];
  readonly creek: JungleCreekData;
  readonly slots: readonly JungleSlotState[];
  readonly pods: readonly JunglePodState[];
  readonly puddles: readonly JunglePuddleState[];
  readonly clear: number;
  height(x: number, z: number): number;
  water(x: number, z: number): number;
  creekAt(x: number, z: number): { d: number; i: number };
}

/** Validates jungle slots, pods, border edges, creek margins, and puddles, returning any warnings. */
export function checkJungleLand(input: JungleLandCheckInput): string[] {
  const { frame, creekCfg: K, creek, slots, pods, puddles, clear, height, water, creekAt } = input;
  const { away, hexAt } = frame;
  const { RIM, FOREIGN, OPEN, STONE } = frame.edges;
  const { count: COUNT, x: cx, z: cz, wide } = creek;
  const said: string[] = [];

  for (const s of slots) {
    let low = Infinity;
    let high = -Infinity;
    let wet = 0;
    for (let ring = 0; ring < 2; ring++) {
      for (let i = 0; i < 12; i++) {
        const far = clear * (ring ? 0.98 : 0.5);
        const x = s.x + Math.cos(i * 0.5236) * far;
        const z = s.z + Math.sin(i * 0.5236) * far;
        const h = height(x, z);
        low = Math.min(low, h);
        high = Math.max(high, h);
        wet = Math.max(wet, water(x, z) - h);
      }
    }
    if (high - low > 0.2) said.push(`the ground under slot ${s.slot} of ${s.hex.key} is not level (${(high - low).toFixed(2)} m across its clear disc)`);
    if (wet > 0.3) said.push(`the water under slot ${s.slot} of ${s.hex.key} is ${wet.toFixed(2)} m deep`);
  }
  for (const p of frame.pods) {
    if (p.hex.role === "inner") continue;
    const round = ([[0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]] as const).map(([dx, dz]) => height(p.x + dx, p.z + dz));
    if (Math.max(...round) - Math.min(...round) > 0.25 || water(p.x, p.z) > height(p.x, p.z) + 0.01) {
      said.push(`a pod could not stand at corner ${p.corner} of ${p.hex.key} (the ground round it: ${round.map((v) => v.toFixed(2)).join(", ")})`);
    }
  }
  for (const seg of [...FOREIGN, ...STONE, ...RIM]) {
    for (let t = 0; t <= 1.0001; t += 0.05) {
      const h = height(lerp(seg[0], seg[2], t), lerp(seg[1], seg[3], t));
      if (Math.abs(h) > 1e-4) {
        said.push(`the ground is at ${h.toFixed(3)} on a line where it must be level (${lerp(seg[0], seg[2], t).toFixed(1)}, ${lerp(seg[1], seg[3], t).toFixed(1)})`);
        break;
      }
    }
  }
  let foreign = Infinity;
  let rim = Infinity;
  let open = Infinity;
  for (let i = 0; i <= COUNT; i++) {
    const half = (wide[i] as number) / 2;
    if (half < 0.02) continue;
    const x = cx[i] as number;
    const z = cz[i] as number;
    foreign = Math.min(foreign, away(FOREIGN, x, z) - half);
    rim = Math.min(rim, away(RIM, x, z) - half);
    open = Math.min(open, away(OPEN, x, z) - half);
    if (hexAt(x, z)?.role !== "landmark") {
      said.push(`the creek leaves the landmark at ${x.toFixed(1)}, ${z.toFixed(1)}`);
      break;
    }
  }
  if (foreign < K.keep.foreign) said.push(`the creek's water comes within ${foreign.toFixed(2)} m of another sector's line`);
  if (rim < K.keep.rim) said.push(`the creek's water comes within ${rim.toFixed(2)} m of the arena's rim`);
  if (open < K.keep.open) said.push(`the creek's water comes within ${open.toFixed(2)} m of the middle hexes`);
  for (const s of slots) {
    const b = creekAt(s.x, s.z);
    if (b.d - (wide[b.i] as number) / 2 < clear) said.push(`the creek's water reaches the clear disc of slot ${s.slot} of ${s.hex.key}`);
  }
  for (const p of pods) {
    const b = creekAt(p.x, p.z);
    if (b.d - (wide[b.i] as number) / 2 < 0.45) said.push(`the creek's water reaches the pod's place at corner ${p.corner} of ${p.hex.key}`);
  }
  for (const p of puddles) {
    const h = hexAt(p.x, p.z);
    if (h?.role !== "middle") said.push(`a puddle at ${p.x.toFixed(1)}, ${p.z.toFixed(1)} is not on the middle hexes`);
    for (const s of frame.spots) if (Math.hypot(s.x - p.x, s.z - p.z) < clear + p.radius * 1.25) said.push(`a puddle at ${p.x.toFixed(1)}, ${p.z.toFixed(1)} reaches the clear disc of slot ${s.slot} of ${s.hex.key}`);
    if (Math.min(away(FOREIGN, p.x, p.z), away(STONE, p.x, p.z)) < p.radius * 1.25 + 1) said.push(`a puddle at ${p.x.toFixed(1)}, ${p.z.toFixed(1)} lies too near a line it may not reach`);
    if (frame.podRoom(p.x, p.z) < p.radius * 1.25) said.push(`a puddle at ${p.x.toFixed(1)}, ${p.z.toFixed(1)} lies on a pod's place`);
  }
  return said;
}
