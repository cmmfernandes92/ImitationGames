import { clamp01 } from "../../../../../../../stage/kit/land/recipes/noise.ts";
import type { Random } from "../../../../../../../stage/kit/rng.ts";
import type { HexRole } from "../../../../../board/recipes/sector-frame.ts";
import { CLEAR, cornerOffset, CORNERS, hexInset, hexOutline, slotOffset, SLOTS, type SlotIndex } from "../../../../../board/recipes/slots.ts";
import type { SectorRecipeHex } from "../../recipes/meshes.ts";
import { DESIGN, polar, rad, ROOT3 } from "./config.ts";

/** Pure local North-sector frame, hex edge classification, and slot/pod topology for the forest sector. */

export interface LocalHex {
  readonly key: string;
  readonly role: HexRole;
  readonly c: [number, number];
}

export type Seg = readonly [number, number, number, number];

export interface SpotEntry {
  readonly hex: LocalHex;
  readonly slot: SlotIndex;
  readonly x: number;
  readonly z: number;
  level: number;
}

export interface ForestFrame {
  readonly k: number;
  readonly clear: number;
  readonly turn: number;
  readonly cos: number;
  readonly sin: number;
  readonly quarter: number;
  readonly hexes: readonly LocalHex[];
  readonly wood: readonly LocalHex[];
  readonly edge: readonly LocalHex[];
  readonly inner: LocalHex;
  readonly RIM: readonly Seg[];
  readonly FOREIGN: readonly Seg[];
  readonly OPEN: readonly Seg[];
  readonly STONE: readonly Seg[];
  readonly LINES: readonly Seg[];
  readonly SPOTS: SpotEntry[];
  readonly PODS: readonly [number, number][];
  readonly landings: SpotEntry[];
  toLocal(x: number, z: number): [number, number];
  toWorld(x: number, z: number): [number, number];
  world(x: number, y: number, z: number): [number, number, number];
  away(segs: readonly Seg[], x: number, z: number): number;
  hexAt(x: number, z: number): LocalHex | null;
  depth(x: number, z: number): number;
  podRoom(x: number, z: number): number;
}

/** Samples a random `(x, z)` point inside `h` in local design metres. */
export function somewhere(h: LocalHex, r: Random): [number, number] {
  const a = r() * 6.28;
  const d = DESIGN * 0.97 * Math.sqrt(r());
  return [h.c[0] + Math.cos(a) * d, h.c[1] + Math.sin(a) * d];
}

/** Builds the pure rotated North-sector frame, classified edge segments, and slot/pod lists. */
export function buildForestFrame(env: {
  readonly size: number;
  readonly axis: number;
  readonly hexes: readonly SectorRecipeHex[];
}): ForestFrame {
  const S = DESIGN;
  const k = env.size / DESIGN;
  const clear = CLEAR / k;
  const turn = rad(env.axis);
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  const quarter = Math.round(env.axis / 60);
  const toLocal = (x: number, z: number): [number, number] => [(x * cos + z * sin) / k, (-x * sin + z * cos) / k];
  const toWorld = (x: number, z: number): [number, number] => [(x * cos - z * sin) * k, (x * sin + z * cos) * k];
  const world = (x: number, y: number, z: number): [number, number, number] => {
    const [wx, wz] = toWorld(x, z);
    return [wx, y * k, wz];
  };

  const hexes: LocalHex[] = env.hexes.map((h) => ({ key: h.key, role: h.role, c: toLocal(h.centre[0], h.centre[1]) }));
  const role = (name: HexRole): LocalHex[] => hexes.filter((h) => h.role === name).sort((a, b) => a.c[0] - b.c[0]);
  const wood = role("landmark");
  const edge = role("middle");
  const inner = role("inner")[0] as LocalHex;
  const OUT = hexOutline(S);
  const RIM: Seg[] = [];
  const FOREIGN: Seg[] = [];
  const OPEN: Seg[] = [];
  const STONE: Seg[] = [];
  const LINES: Seg[] = [];
  for (const h of hexes) {
    for (let i = 0; i < 6; i++) {
      const [dx, dz] = polar(60 * i + 30, S * ROOT3);
      const nx = h.c[0] + dx;
      const nz = h.c[1] + dz;
      const a = OUT[i] as [number, number];
      const b = OUT[(i + 1) % 6] as [number, number];
      const seg: Seg = [h.c[0] + a[0], h.c[1] + a[1], h.c[0] + b[0], h.c[1] + b[1]];
      const other = hexes.find((o) => Math.hypot(o.c[0] - nx, o.c[1] - nz) < 0.01);
      const q = nx / (1.5 * S);
      const onBoard = Math.max(Math.abs(q), Math.abs(nz / (ROOT3 * S) - q / 2), Math.abs(nz / (ROOT3 * S) + q / 2)) < 3.5;
      LINES.push(seg);
      if (!other) (onBoard ? FOREIGN : RIM).push(seg);
      else if (h.role === "landmark" && other.role === "middle") OPEN.push(seg);
      else if (h.role === "middle" && other.role === "inner") STONE.push(seg);
    }
  }

  const away = (segs: readonly Seg[], x: number, z: number): number => {
    let best = Infinity;
    for (const s of segs) {
      const vx = s[2] - s[0];
      const vz = s[3] - s[1];
      const t = clamp01(((x - s[0]) * vx + (z - s[1]) * vz) / (vx * vx + vz * vz));
      const d = Math.hypot(x - s[0] - vx * t, z - s[1] - vz * t);
      if (d < best) best = d;
    }
    return best;
  };
  const hexAt = (x: number, z: number): LocalHex | null => {
    let best: LocalHex | null = null;
    let most = -1e-6;
    for (const h of hexes) {
      const i = hexInset(x - h.c[0], z - h.c[1], S);
      if (i > most) {
        most = i;
        best = h;
      }
    }
    return best;
  };
  const depth = (x: number, z: number): number => Math.min(away(OPEN, x, z), away(FOREIGN, x, z));

  const SPOTS: SpotEntry[] = [];
  const PODS: [number, number][] = [];
  for (const h of hexes) {
    for (const s of SLOTS) {
      const [x, z] = slotOffset(s, S);
      SPOTS.push({ hex: h, slot: s, x: h.c[0] + x, z: h.c[1] + z, level: 0 });
    }
    for (const c of CORNERS) {
      const [x, z] = cornerOffset(c, S);
      PODS.push([h.c[0] + x, h.c[1] + z]);
    }
  }
  const landings = SPOTS.filter((s) => s.hex.role === "landmark");
  const podRoom = (x: number, z: number): number => {
    let d = Infinity;
    for (const p of PODS) d = Math.min(d, Math.hypot(x - p[0], z - p[1]));
    return d - 0.36;
  };

  return {
    k, clear, turn, cos, sin, quarter, hexes, wood, edge, inner,
    RIM, FOREIGN, OPEN, STONE, LINES, SPOTS, PODS, landings,
    toLocal, toWorld, world, away, hexAt, depth, podRoom,
  };
}
