import { clamp01, lerp, makeNoise, smooth } from "../../../../../../../stage/kit/land/recipes/noise.ts";
import { makeArete, makePeak, type Rise } from "../../../../../../../stage/kit/land/recipes/peaks.ts";
import { rng } from "../../../../../../../stage/kit/rng.ts";
import type { FramePointRef, FrameSpot, SectorFrame } from "../../../../../board/recipes/sector-frame.ts";
import { checkMountainsLand } from "./check.ts";
import { makeMountainsShadow } from "./shadow.ts";
import type { MountainsBenchSpec, MountainsLand, MountainsLie, MountainsSample } from "./types.ts";

/**
 * Pure-maths massif heightfield, faceted rock/strata carving, and ledge/perch bench cutting for mountains.
 */

interface MassifForm {
  readonly name: string;
  readonly x?: number;
  readonly z?: number;
  readonly flat: number;
  readonly scree: boolean;
  readonly peak?: (dx: number, dz: number) => Rise;
  readonly arete?: (x: number, z: number) => Rise;
}

/** Builds the pure-maths mountains heightfield, snow shadow field, and rule checker. */
export function makeMountainsLand(frame: SectorFrame, O: MountainsLie, seed: number, clear: number): MountainsLand {
  const N = makeNoise(seed);
  const r = rng(seed * 131 + 7);
  const { away, hexAt, point } = frame;
  const { RIM, FOREIGN, OPEN, STONE } = frame.edges;

  const forms: MassifForm[] = [];
  O.peaks.forEach((p, i) => {
    const [x, z] = point(p.at);
    forms.push({
      name: p.name ?? String(p.at),
      x,
      z,
      flat: p.flat ?? Infinity,
      scree: !!p.scree,
      peak: makePeak({
        seed: seed + i * 7 + (p.seed ?? 0),
        height: p.height,
        ...(p.radius !== undefined ? { radius: p.radius } : {}),
        ...(p.faces !== undefined ? { faces: p.faces } : {}),
        ...(p.planes !== undefined ? { planes: p.planes } : {}),
        skirt: O.scree,
      }),
    });
  });
  for (const a of O.aretes) {
    for (let i = 0; i < a.path.length - 1; i++) {
      const [p0, h0] = a.path[i] as readonly [FramePointRef, number];
      const [p1, h1] = a.path[i + 1] as readonly [FramePointRef, number];
      const from = point(p0);
      const to = point(p1);
      forms.push({
        name: a.name ?? `${String(p0)}–${String(p1)}`,
        flat: a.flat ?? Infinity,
        scree: !!a.scree,
        arete: makeArete({ from: [from[0], from[1], h0], to: [to[0], to[1], h1], flanks: a.flanks, ends: a.ends, skirt: O.scree }),
      });
    }
  }
  const held = (c: readonly [number, number], d: number): number => c[0] * d + c[1] * d * d;
  const hash = (i: number, j: number, k: number): number => {
    let h = (i * 374761393 + j * 668265263 + k * 1274126177 + seed * 69069) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const broken = (x: number, z: number, [across, tilt, step]: readonly [number, number, number], k: number): number => {
    const gx = x / across;
    const gz = z / across;
    const ix = Math.floor(gx);
    const iz = Math.floor(gz);
    let best = Infinity;
    let bi = 0;
    let bj = 0;
    let bx = 0;
    let bz = 0;
    for (let j = iz - 1; j <= iz + 1; j++) {
      for (let i = ix - 1; i <= ix + 1; i++) {
        const px = i + hash(i, j, k);
        const pz = j + hash(i, j, k + 1);
        const d = (gx - px) ** 2 + (gz - pz) ** 2;
        if (d < best) {
          best = d;
          bi = i;
          bj = j;
          bx = px;
          bz = pz;
        }
      }
    }
    return step * (hash(bi, bj, k + 2) * 2 - 1) + across * tilt * ((gx - bx) * (hash(bi, bj, k + 3) * 2 - 1) + (gz - bz) * (hash(bi, bj, k + 4) * 2 - 1));
  };
  const dipX = Math.sin((O.dip.toward * Math.PI) / 180);
  const dipZ = -Math.cos((O.dip.toward * Math.PI) / 180);
  const fold: MountainsSample = { y: 0, rise: 0, ridge: 0, hollow: 0, gully: 0, rock: 0, scree: 0, wall: 0, ledge: 0 };
  const near = { open: 0, foreign: 0, rim: 0 };
  const raw = (x: number, z: number): MountainsSample => {
    const wx = x + O.warp * N.fbm(x * 0.5 + 9, z * 0.5, 2);
    const wz = z + O.warp * N.fbm(x * 0.5, z * 0.5 + 4, 2);
    let rise = 0;
    let next = 0;
    let ridge = 0;
    let heap = 0;
    for (const f of forms) {
      const s = f.peak ? f.peak(wx - (f.x as number), wz - (f.z as number)) : f.arete!(wx, wz);
      const rv = Math.min(s.rise, f.flat);
      if (rv > rise) {
        next = rise;
        rise = rv;
        ridge = rv < s.rise || f.scree ? 0 : s.ridge;
        heap = f.scree ? 1 : 0;
      } else if (rv > next) {
        next = rv;
      }
    }
    const uneven = 1 + 0.2 * N.fbm(x * 0.33 + 50, z * 0.33, 2);
    near.open = away(OPEN, x, z);
    near.foreign = away(FOREIGN, x, z);
    near.rim = away(RIM, x, z);
    const foot = Math.min(held(O.apron.open, near.open), held(O.apron.foreign, near.foreign)) * uneven;
    const back = O.wall.steep * Math.max(0, near.rim - O.wall.sill) * (1 + O.wall.ragged * N.fbm(x * 0.45 + 70, z * 0.45, 2));
    let scree = heap * smooth(0, 0.3, rise - next);
    let wall = 0;
    if (foot < rise) {
      scree = Math.max(scree, smooth(0, 0.45, rise - foot));
      rise = foot;
      ridge *= 1 - scree;
    }
    if (back < rise) {
      wall = smooth(0, 0.6, rise - back);
      rise = back;
      scree *= 1 - wall;
    }
    const rock = smooth(O.scree, O.scree + 0.9, rise) * (1 - 0.85 * scree);
    if (scree > 0) rise += scree * smooth(0.1, 0.8, rise) * (O.talus[0] * N.fbm(x * 1.1 + 5, z * 1.1, 2) + O.talus[1] * N.fbm(x * 3.7, z * 3.7 + 8, 2));
    const body = rise < 3 ? rise : 3 + (rise - 3) * 0.25;
    const great = N.ridged(wx * 0.17 + 31, wz * 0.17, 2, 0.5);
    let m = rise + body * O.crease[0] * rock * 0.5 * (N.ridged(wx * 0.55, wz * 0.55, 4, 0.5) - 0.45) + rise * O.crease[1] * rock * (great - 0.5);
    if (rock > 0.02) m += rock * smooth(0.2, 1.2, rise) * (broken(wx, wz, O.facets[0], 11) + broken(wx, wz, O.facets[1], 23));
    const lie = m + O.dip.fall * (x * dipX + z * dipZ) + O.dip.rolling * N.fbm(x * 0.22 + 17, z * 0.22, 2);
    const bed = lie * O.beds[0];
    const step = Math.floor(bed);
    m += ((step + smooth(0.25, 0.75, bed - step)) / O.beds[0] - lie) * O.beds[1] * rock * clamp01(0.75 + 0.9 * N.fbm(x * 0.4 + 2, z * 0.4 + 44, 2));
    fold.rise = Math.max(m, 0);
    fold.ridge = ridge;
    fold.rock = rock;
    fold.scree = scree;
    fold.wall = wall;
    fold.hollow = rock * Math.exp(-(rise - next) / 0.4);
    fold.gully = rock * smooth(0.5, 0.2, great);
    return fold;
  };
  const micro = (x: number, z: number): number => O.micro[0] * N.fbm(x * 0.4, z * 0.4, 3) + O.micro[1] * N.fbm(x * 2.2, z * 2.2, 2);

  const named = (s: FrameSpot): string => `${s.hex.name}.S${s.slot}`;
  const about = (x: number, z: number, radDist: number): [number, number] => {
    let low = raw(x, z).rise;
    let sum = low;
    for (let i = 0; i < 12; i++) {
      const v = raw(x + Math.cos(i * 0.5236) * radDist, z + Math.sin(i * 0.5236) * radDist).rise;
      low = Math.min(low, v);
      sum += v;
    }
    return [low, sum / 13];
  };
  const cut = <T extends { readonly x: number; readonly z: number }>(s: T, Q: MountainsBenchSpec, flat: number, word?: number) => {
    const [low, mean] = about(s.x, s.z, flat);
    const e = 0.4;
    const gx = raw(s.x + e, s.z).rise - raw(s.x - e, s.z).rise;
    const gz = raw(s.x, s.z + e).rise - raw(s.x, s.z - e).rise;
    const steep = Math.hypot(gx, gz) / (2 * e);
    const g = Math.hypot(gx, gz) || 1;
    const along = Math.atan2(gx, -gz) + (r() - 0.5) * 0.7;
    const lean = Q.lean * Math.min(1, steep);
    const n = Q.sides[0] + Math.floor(r() * (Q.sides[1] - Q.sides[0] + 1));
    const start = r() * 6.28;
    const sides: [number, number][] = Array.from({ length: n }, (_, i) => {
      const a = start + ((i + (r() - 0.5) * 0.5) / n) * 6.28;
      const lie = Math.abs(Math.cos(a - along));
      const far = flat * lerp(1.02, lerp(Q.long[0], Q.long[1], r()), lie * lie);
      return [Math.cos(a) / far, Math.sin(a) / far];
    });
    return {
      ...s,
      level: word ?? lerp(low, mean, Q.lip),
      down: [(-gx / g) * lean, (-gz / g) * lean] as [number, number],
      sides,
      reach: Q.reach,
      ragged: Q.ragged,
      fill: Q.fill,
      far: flat * Q.long[1] * Q.reach * (1 + Q.ragged) + 0.1,
    };
  };
  const ledges = frame.spots.filter((s) => s.hex.role === "landmark").map((s) => cut(s, O.ledge, clear + O.ledge.flat, O.ledges[named(s)]));
  const perches = frame.pods.filter((p) => p.hex.role === "landmark").map((p) => cut(p, O.perch, O.perch.flat));
  const cuts = [...ledges, ...perches];

  const massif = (x: number, z: number): MountainsSample => {
    const f = raw(x, z);
    f.ledge = 0;
    for (const c of cuts) {
      const dx = x - c.x;
      const dz = z - c.z;
      if (Math.abs(dx) > c.far || Math.abs(dz) > c.far) continue;
      let q = 0;
      for (const [sx, sz] of c.sides) q = Math.max(q, dx * sx + dz * sz);
      const floor = c.level - dx * c.down[0] - dz * c.down[1];
      const reach = f.rise > floor ? c.reach * (1 + c.ragged * N.fbm(x * 0.9 + 13, z * 0.9, 2)) : c.fill;
      if (q >= reach) continue;
      const w = smooth(reach, 1, q);
      f.rise = lerp(f.rise, floor, w);
      f.ledge = Math.max(f.ledge, w);
      f.ridge *= 1 - w;
      f.gully *= 1 - w;
    }
    return f;
  };
  const settle = (line: number, rim: number): number => smooth(0.03, 0.6, line) * smooth(0.01, 0.2, rim);
  const level = (x: number, z: number): number => settle(Math.min(away(FOREIGN, x, z), away(OPEN, x, z), away(STONE, x, z)), away(RIM, x, z));
  const sample = (x: number, z: number): MountainsSample => {
    const h = hexAt(x, z);
    if (h?.role === "landmark") {
      const f = massif(x, z);
      f.y = (f.rise + micro(x, z)) * settle(Math.min(near.foreign, near.open), near.rim);
      return f;
    }
    fold.rise = fold.ridge = fold.hollow = fold.gully = fold.rock = fold.scree = fold.wall = fold.ledge = 0;
    fold.y = h && h.role !== "inner" ? micro(x, z) * settle(Math.min(away(FOREIGN, x, z), away(OPEN, x, z), away(STONE, x, z)), Infinity) : 0;
    return fold;
  };
  const height = (x: number, z: number): number => sample(x, z).y;

  const { toSun, shade } = makeMountainsShadow({ frame, O, height });
  const summits = forms
    .filter((f) => f.peak && !f.scree && f.flat === Infinity)
    .map((f) => ({ name: f.name, x: f.x as number, z: f.z as number, y: height(f.x as number, f.z as number) }));

  return {
    height,
    sample,
    massif,
    level,
    ledges,
    perches,
    summits,
    shade,
    toSun,
    check: () => checkMountainsLand({ frame, clear, height }),
  };
}
