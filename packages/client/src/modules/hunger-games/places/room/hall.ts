import * as THREE from "three";
import { makeFrames, type FrameLamp, type WallFrame } from "../../../../stage/kit/building/wall-frame.ts";
import type { Builder, Point } from "../../../../stage/kit/builder.ts";
import type { ArenaHallSpec } from "../../layout.ts";

/**
 * The Capitol's Gamemakers' hall: dark basalt piers with brass trim, alternating crimson lacquer and brushed-bronze
 * chevron bays, recessed joint lighting strips, far-end hairline niche, ceiling beams/ring, and hexagonal brass
 * floor inlay. Each wall clones its own lit materials so strip lights only shade the nearby surfaces.
 */

export interface HallWallGroup {
  readonly key: string;
  readonly materials: readonly THREE.MeshStandardMaterial[];
  readonly lamps: FrameLamp[];
  /** World bounding rectangle `[x0, z0, x1, z1]` (metres). */
  readonly box: readonly [number, number, number, number];
}

export interface HallReach {
  readonly x: number;
  readonly back: number;
  readonly front: number;
  readonly deep: number;
  readonly top: number;
}

export interface BuiltHall {
  readonly lamps: readonly FrameLamp[];
  readonly groups: readonly HallWallGroup[];
  /** Z coordinates of the side-wall pier rows (metres). */
  readonly rows: readonly number[];
  readonly reach: HallReach;
}

const LIT = ["basalt", "crimson", "bronze", "capitol"] as const;

/** Builds the Gamemakers' hall geometry into `b` and returns its wall groups, lamps, pier rows, and extents. */
export function buildHall(b: Builder, M: Readonly<Record<string, THREE.MeshStandardMaterial>>, H: ArenaHallSpec): BuiltHall {
  const lamps: FrameLamp[] = [];
  const half = H.nave / 2;
  const P = H.pier;
  const S = H.slot;
  const B = H.bay;
  const N = H.bench;
  const wallX = half + P.proud;
  const zb = -H.back;
  const zf = H.front;
  const top = H.height;

  const groups: HallWallGroup[] = [];
  const matOf = (name: string): THREE.MeshStandardMaterial => {
    const m = M[name];
    if (!m) throw new Error(`hall: missing material "${name}"`);
    return m;
  };
  const wall = (key: string, origin: Point, along: Point, normal: Point, length: number): WallFrame => {
    const own: Record<string, THREE.MeshStandardMaterial> = { ...M };
    for (const name of LIT) {
      const cloned = matOf(name).clone();
      cloned.name = `${name}-${key}`;
      own[name] = cloned;
    }
    const end: Point = [origin[0] + along[0] * length, origin[1] + along[1] * length];
    const group: HallWallGroup = {
      key,
      materials: LIT.map((name) => own[name] as THREE.MeshStandardMaterial),
      lamps: [],
      box: [Math.min(origin[0], end[0]), Math.min(origin[1], end[1]), Math.max(origin[0], end[0]), Math.max(origin[1], end[1])],
    };
    groups.push(group);
    return makeFrames(b, own, { lamps: group.lamps }).wall(origin, along, normal);
  };
  const overhead: HallWallGroup = { key: "overhead", materials: [matOf("basalt")], lamps: [], box: [-wallX, zb, wallX, zf] };
  const { lamp } = makeFrames(b, M, { lamps: overhead.lamps });

  const pier = (W: WallFrame, u0: number, u1: number, { slots = [true, true] as readonly [boolean, boolean], bench = true } = {}): void => {
    W.courses("basalt", [u0, u1], [0, top], [0, P.proud], 3);
    for (const u of [u0, u1]) W.block("capitol", [u - P.trim / 2, u + P.trim / 2], [0.02, top - 0.02], [P.proud - P.trim * 0.6, P.proud + P.trim * 0.4], 0.003);
    if (slots[0]) W.lamp("strip", [u0 - S.inset, S.from, S.out], [u0 - S.inset, S.to, S.out], S.width, [-1, 0, 1]);
    if (slots[1]) W.lamp("strip", [u1 + S.inset, S.from, S.out], [u1 + S.inset, S.to, S.out], S.width, [1, 0, 1]);
    if (!bench) return;
    const front = P.proud + N.gap;
    W.block("basalt", [u0 - N.wing, u1 + N.wing], [0, N.height], [front, front + N.depth], 0.02);
    W.lamp("uplight", [u0 + 0.05, N.height - N.lamp, P.proud + N.gap * 0.5], [u1 - 0.05, N.height - N.lamp, P.proud + N.gap * 0.5], N.gap * 0.5, [0, 1, 0]);
  };

  const bay = (W: WallFrame, u0: number, u1: number, kind: "chevron" | "crimson", rise: boolean, { lit = true } = {}): void => {
    const y0 = N.step.height;
    W.block("basalt", [u0, u1], [0, y0], [0, N.step.depth], 0.016);
    if (kind === "chevron") {
      const ya = rise ? B.cut[0] : B.cut[1];
      const yb = rise ? B.cut[1] : B.cut[0];
      W.sheet("crimson", [[u0, y0], [u1, y0], [u1, yb + B.lap], [u0, ya + B.lap]], 0, B.crimson);
      const boards = Math.max(1, Math.round((u1 - u0) / B.board));
      const cutAt = (u: number): number => ya + ((yb - ya) * (u - u0)) / (u1 - u0);
      for (let k = 0; k < boards; k++) {
        const a = u0 + ((u1 - u0) * k) / boards + (k ? B.joint / 2 : 0);
        const c = u0 + ((u1 - u0) * (k + 1)) / boards - (k < boards - 1 ? B.joint / 2 : 0);
        W.sheet("bronze", [[a, cutAt(a)], [c, cutAt(c)], [c, top], [a, top]], 0, B.bronze);
      }
      if (!lit) return;
      const slope = new THREE.Vector2(u1 - u0, yb - ya).normalize();
      const down: [number, number] = [slope.y, -slope.x];
      const k = H.cove.drop;
      const d = (B.crimson + B.bronze) / 2 + 0.01;
      W.lamp("cove", [u0 + 0.05 + down[0] * k, ya + down[1] * k, d], [u1 - 0.05 + down[0] * k, yb + down[1] * k, d], H.cove.width, [down[0], down[1], 0.25]);
    } else {
      const ya = rise ? B.seam[0] : B.seam[1];
      const yb = rise ? B.seam[1] : B.seam[0];
      W.sheet("crimson", [[u0, y0], [u1, y0], [u1, yb], [u0, ya]], 0, B.crimson);
      W.sheet("crimson", [[u0, ya], [u1, yb], [u1, top], [u0, top]], 0, B.crimson - 0.03);
      const up = H.seam.width * 0.6;
      if (lit) W.lamp("seam", [u0 + 0.02, ya + up, B.crimson - 0.02], [u1 - 0.02, yb + up, B.crimson - 0.02], H.seam.width, [0, 0, 1], false);
    }
  };

  // Side walls
  const rows: number[] = [];
  for (let z = P.pitch / 2; z + P.width / 2 < zf - 0.3; z += P.pitch) rows.push(z);
  for (let z = -P.pitch / 2; z - P.width / 2 > zb + 0.3; z -= P.pitch) rows.push(z);
  rows.sort((a, c) => a - c);
  const length = zf - zb;
  for (const sx of [-1, 1]) {
    const W = wall(sx < 0 ? "left" : "right", [sx * wallX, zb], [0, 1], [-sx, 0], length);
    W.courses("basalt", [0, length], [0, top], [-0.5, 0], 3);
    let from = 0;
    let i = 0;
    for (const z of rows) {
      const u0 = z - P.width / 2 - zb;
      const u1 = u0 + P.width;
      if (u0 - from > 0.9) bay(W, from, u0, i % 2 ? "chevron" : "crimson", i % 4 < 2);
      else if (u0 - from > 0.05) W.courses("basalt", [from, u0], [0, top], [0, B.bronze], 3);
      pier(W, u0, u1, { slots: [u0 - from > 0.9, true] });
      from = u1;
      i++;
    }
    if (length - from > 0.9) bay(W, from, length, i % 2 ? "chevron" : "crimson", i % 4 < 2);
    else if (length - from > 0.05) W.courses("basalt", [from, length], [0, top], [0, B.bronze], 3);
  }

  // End walls (far has the hairline niche; near is closed)
  const endWall = (W: WallFrame, { niche, benches, lit }: { niche: boolean; benches: boolean; lit: boolean }): void => {
    const c = wallX;
    const [e0, e1, e2] = H.ends;
    const n = H.niche;
    for (const s of [-1, 1]) {
      const U = (x0: number, x1: number): [number, number] => (s > 0 ? [c + x0, c + x1] : [c - x1, c - x0]);
      W.courses("basalt", U(niche ? n.width / 2 : 0, c), [0, top], [-0.5, 0], 3);
      const [p0a, p0b] = U(e0, e1);
      pier(W, p0a, p0b, { bench: false, slots: niche ? [s < 0, s > 0] : [true, true] });
      const [b0a, b0b] = U(e1, e2);
      bay(W, b0a, b0b, "chevron", s > 0, { lit });
      const [p1a, p1b] = U(e2, e2 + P.width);
      pier(W, p1a, p1b, { bench: benches });
      const [b1a, b1b] = U(e2 + P.width, c);
      bay(W, b1a, b1b, "crimson", s < 0, { lit });
    }
    if (!niche) {
      W.sheet("crimson", [[c - e0, 0], [c + e0, 0], [c + e0, top], [c - e0, top]], 0, B.crimson);
      return;
    }
    W.courses("basalt", [c - n.width / 2, c + n.width / 2], [0, top], [-n.depth - 0.4, -n.depth], 3);
    const h = n.hairline;
    for (const s of [-1, 1]) W.lamp("strip", [c + (s * h.apart) / 2, h.from, -n.depth + 0.012], [c + (s * h.apart) / 2, h.to, -n.depth + 0.012], h.width, [0, 0, 1]);
  };
  endWall(wall("far", [-wallX, zb], [1, 0], [0, 1], 2 * wallX), { niche: true, benches: true, lit: true });
  endWall(wall("near", [wallX, zf], [-1, 0], [0, -1], 2 * wallX), { niche: false, benches: false, lit: false });

  // Ceiling slab, cross-beams, hexagonal overhead light ring, and floor brass inlay
  b.box(matOf("ceiling"), [2 * wallX + 1.2, 0.5, length + 2.4], [0, top + 0.25, (zf + zb) / 2], { round: 0.01 });
  for (const z of rows) b.block(matOf("basalt"), [2 * wallX, 0.7, P.width * 0.7], [0, top - 0.35, z], { round: 0.02, skew: 0 });
  const hexRing = (radius: number, each: (p: Point, q: Point, a: number) => void): void => {
    const apothem = radius * Math.cos(Math.PI / 6);
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      const mid: [number, number] = [Math.sin(a) * apothem, Math.cos(a) * apothem];
      const along: [number, number] = [Math.cos(a) * radius * 0.5, -Math.sin(a) * radius * 0.5];
      each([mid[0] - along[0], mid[1] - along[1]], [mid[0] + along[0], mid[1] + along[1]], a);
    }
  };
  hexRing(H.ring.radius, (p, q) => lamp("strip", [p[0], top - 0.012, p[1]], [q[0], top - 0.012, q[1]], H.ring.width, [0, -1, 0], false));

  const I = H.inlay;
  hexRing(I.ring, (p, q, a) => b.box(matOf("capitol"), [I.ring + I.width * 0.5, 0.008, I.width], [(p[0] + q[0]) / 2, 0.002, (p[1] + q[1]) / 2], { ry: a, round: 0.002 }));

  groups.push(overhead);
  for (const g of groups) lamps.push(...g.lamps);
  return { lamps, groups, rows, reach: { x: wallX, back: zb, front: zf, deep: zb - H.niche.depth - 0.6, top } };
}
