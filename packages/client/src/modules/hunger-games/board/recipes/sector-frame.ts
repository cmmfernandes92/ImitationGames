import { cornerOffset, CORNERS, hexInset, hexOutline, slotOffset, SLOTS, type CornerIndex, type SlotIndex } from "./slots.ts";

/**
 * Local North-sector coordinate frame (`design` metres circumradius, x east, z south, Cornucopia at origin,
 * sector midline due north) and geometric rules for one six-hex sector: named hexes (`W`, `A`, `E`, `MW`, `M`, `I`),
 * classified edges, slot/pod centres, named lattice points, and arena↔frame transforms.
 */

/** Ring number to arena role name. */
export type HexRole = "cornucopia" | "inner" | "middle" | "landmark";

export type SectorHexName = "W" | "A" | "E" | "MW" | "M" | "I";
export type FrameEdge = readonly [number, number, number, number];
export type FramePointRef = string | readonly [number, number];

export interface FrameHex {
  readonly key: string;
  readonly role: HexRole;
  name: SectorHexName;
  readonly c: [number, number];
}

export interface FrameSpot {
  readonly hex: FrameHex;
  readonly slot: SlotIndex;
  readonly x: number;
  readonly z: number;
}

export interface FramePod {
  readonly hex: FrameHex;
  readonly corner: CornerIndex;
  readonly x: number;
  readonly z: number;
}

export interface FrameEdges {
  readonly RIM: FrameEdge[];
  readonly FOREIGN: FrameEdge[];
  readonly OPEN: FrameEdge[];
  readonly STONE: FrameEdge[];
  readonly OWN: FrameEdge[];
  readonly LINES: FrameEdge[];
}

export interface SectorFrameEnv {
  readonly axis: number;
  readonly size: number;
  readonly hexes: readonly { readonly key: string; readonly role: HexRole; readonly centre: readonly [number, number] }[];
}

export interface SectorFrame {
  readonly S: number;
  readonly k: number;
  readonly turn: number;
  readonly quarter: number;
  toLocal(x: number, z: number): [number, number];
  toWorld(x: number, z: number): [number, number];
  world(x: number, y: number, z: number): [number, number, number];
  place<T extends { rotation: { y: number }; scale: { setScalar(v: number): unknown } }>(group: T): T;
  readonly hexes: readonly FrameHex[];
  hex(name: SectorHexName): FrameHex | undefined;
  role(name: HexRole): FrameHex[];
  hexAt(x: number, z: number): FrameHex | null;
  readonly edges: FrameEdges;
  away(segs: readonly FrameEdge[], x: number, z: number): number;
  readonly spots: readonly FrameSpot[];
  readonly pods: readonly FramePod[];
  podRoom(x: number, z: number): number;
  point(name: FramePointRef): [number, number];
  arenaSlots(slots: readonly number[]): number[];
}

const ROOT3 = Math.sqrt(3);
const DEG = Math.PI / 180;
const polar = (deg: number, d: number): [number, number] => [d * Math.cos(deg * DEG), -d * Math.sin(deg * DEG)];
const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/** Builds the canonical North-sector coordinate frame and geometric queries for a sector env. */
export function sectorFrame(env: SectorFrameEnv, design = 7.5): SectorFrame {
  const S = design;
  const k = env.size / S;
  const turn = env.axis * DEG;
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  const quarter = Math.round(env.axis / 60);
  const toLocal = (x: number, z: number): [number, number] => [(x * cos + z * sin) / k, (-x * sin + z * cos) / k];
  const toWorld = (x: number, z: number): [number, number] => [(x * cos - z * sin) * k, (x * sin + z * cos) * k];
  const world = (x: number, y: number, z: number): [number, number, number] => {
    const [wx, wz] = toWorld(x, z);
    return [wx, y * k, wz];
  };

  const hexes: FrameHex[] = env.hexes.map((h) => ({
    key: h.key,
    role: h.role,
    name: "I",
    c: toLocal(h.centre[0], h.centre[1]),
  }));
  const role = (name: HexRole): FrameHex[] => hexes.filter((h) => h.role === name).sort((a, b) => a.c[0] - b.c[0]);
  const landmarkNames: readonly SectorHexName[] = ["W", "A", "E"];
  role("landmark").forEach((h, i) => { h.name = landmarkNames[i] ?? "A"; });
  const middleNames: readonly SectorHexName[] = ["MW", "M"];
  role("middle").forEach((h, i) => { h.name = middleNames[i] ?? "M"; });
  role("inner").forEach((h) => { h.name = "I"; });
  const byName = new Map<string, FrameHex>(hexes.map((h) => [h.name, h]));

  const OUT = hexOutline(S);
  const edges: FrameEdges = { RIM: [], FOREIGN: [], OPEN: [], STONE: [], OWN: [], LINES: [] };
  for (const h of hexes) {
    for (let i = 0; i < 6; i++) {
      const [dx, dz] = polar(60 * i + 30, S * ROOT3);
      const nx = h.c[0] + dx;
      const nz = h.c[1] + dz;
      const a = OUT[i] as [number, number];
      const b = OUT[(i + 1) % 6] as [number, number];
      const seg: FrameEdge = [h.c[0] + a[0], h.c[1] + a[1], h.c[0] + b[0], h.c[1] + b[1]];
      const other = hexes.find((o) => Math.hypot(o.c[0] - nx, o.c[1] - nz) < 0.01);
      const q = nx / (1.5 * S);
      const onBoard = Math.max(Math.abs(q), Math.abs(nz / (ROOT3 * S) - q / 2), Math.abs(nz / (ROOT3 * S) + q / 2)) < 3.5;
      edges.LINES.push(seg);
      if (!other) (onBoard ? edges.FOREIGN : edges.RIM).push(seg);
      else if (h.role === "landmark" && other.role === "middle") edges.OPEN.push(seg);
      else if (h.role === "middle" && other.role === "inner") edges.STONE.push(seg);
      else if (h.role === other.role && h.c[0] < other.c[0]) edges.OWN.push(seg);
    }
  }
  const away = (segs: readonly FrameEdge[], x: number, z: number): number => {
    let best = Infinity;
    for (const s of segs) {
      const vx = s[2] - s[0];
      const vz = s[3] - s[1];
      const t = clamp01(((x - s[0]) * vx + (z - s[1]) * vz) / (vx * vx + vz * vz));
      const dx = x - s[0] - vx * t;
      const dz = z - s[1] - vz * t;
      const d = dx * dx + dz * dz;
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  };
  const hexAt = (x: number, z: number): FrameHex | null => {
    let best: FrameHex | null = null;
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

  const spots: FrameSpot[] = [];
  const pods: FramePod[] = [];
  for (const h of hexes) {
    for (const s of SLOTS) {
      const [x, z] = slotOffset(s, S);
      spots.push({ hex: h, slot: s, x: h.c[0] + x, z: h.c[1] + z });
    }
    for (const c of CORNERS) {
      const [x, z] = cornerOffset(c, S);
      pods.push({ hex: h, corner: c, x: h.c[0] + x, z: h.c[1] + z });
    }
  }
  const podRoom = (x: number, z: number): number => {
    let d = Infinity;
    for (const p of pods) d = Math.min(d, Math.hypot(x - p.x, z - p.z));
    return d - 0.36;
  };

  const point = (name: FramePointRef): [number, number] => {
    if (Array.isArray(name)) return [name[0], name[1]];
    const str = name as string;
    const m = /^([A-Z]+)\.([A-Z])(\d?)$/.exec(str);
    const h = m ? byName.get(m[1] as string) : undefined;
    if (!m || !h) throw new Error(`sector frame: no point called "${str}"`);
    const n = Number(m[3] || 0);
    const at = (deg: number, d: number): [number, number] => {
      const [x, z] = polar(deg, d);
      return [h.c[0] + x, h.c[1] + z];
    };
    const between = (t: number): [number, number] => {
      const a = at(60 * n, S);
      const b = at(60 * (n + 1), S);
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    };
    switch (m[2]) {
      case "C": return [h.c[0], h.c[1]];
      case "S": {
        const [x, z] = slotOffset(n, S);
        return [h.c[0] + x, h.c[1] + z];
      }
      case "P": {
        const [x, z] = cornerOffset(n, S);
        return [h.c[0] + x, h.c[1] + z];
      }
      case "T": return at(60 * n, S / 3);
      case "U": return at(60 * n, (2 * S) / 3);
      case "V": return at(60 * n, S);
      case "X": return between(1 / 3);
      case "Y": return between(2 / 3);
      default: throw new Error(`sector frame: no point called "${str}"`);
    }
  };

  return {
    S,
    k,
    turn,
    quarter,
    toLocal,
    toWorld,
    world,
    place(group) {
      group.rotation.y = -turn;
      group.scale.setScalar(k);
      return group;
    },
    hexes,
    hex: (name) => byName.get(name),
    role,
    hexAt,
    edges,
    away,
    spots,
    pods,
    podRoom,
    point,
    arenaSlots: (slots) => slots.map((s) => (s === 0 ? 0 : ((s - 1 + quarter + 6) % 6) + 1)),
  };
}
