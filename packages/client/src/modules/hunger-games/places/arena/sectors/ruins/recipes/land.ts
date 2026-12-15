import { clamp01, makeNoise, smooth } from "../../../../../../../stage/kit/land/recipes/noise.ts";
import type { SectorFrame } from "../../../../../board/recipes/sector-frame.ts";
import { checkRuinsLand } from "./land-check.ts";
import type { ResolvedFlight, ResolvedTerrace, RuinsLand, RuinsLie } from "./land-spec.ts";

/**
 * Pure-maths terraced hill, hex benches, flights of steps, and mounds for the ruins sector.
 */

const ROOT3 = Math.sqrt(3);

/** Builds the pure-maths ruins heightfield, terraces, flights, and rule checker. */
export function makeRuinsLand(frame: SectorFrame, O: RuinsLie, seed: number, clear: number): RuinsLand {
  const N = makeNoise(seed);
  const { S, away, hexAt, point } = frame;
  const { RIM, FOREIGN, OPEN, STONE } = frame.edges;
  const hx = S / 2;
  const hz = S / (2 * ROOT3);
  const [R0, R1] = O.bench;

  const onBoard = (x: number, z: number): boolean => {
    const fq = ((2 / 3) * x) / S;
    const fr = (-x / 3 + (ROOT3 / 3) * z) / S;
    const fs = -fq - fr;
    let q = Math.round(fq);
    let r = Math.round(fr);
    const s = Math.round(fs);
    const dq = Math.abs(q - fq);
    const dr = Math.abs(r - fr);
    const ds = Math.abs(s - fs);
    if (dq > dr && dq > ds) q = -r - s;
    else if (dr > ds) r = -q - s;
    return Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) <= 3;
  };

  const cell = (x: number, z: number): [number, number] => {
    const u = x / hx;
    const v = z / hz;
    return [Math.round((u + v) / 2), Math.round((u - v) / 2)];
  };
  const key = (i: number, j: number): number => i * 1000 + j;
  const said = new Map<number, number>();
  const named = new Map<string, number>();
  for (const h of frame.hexes) {
    for (let n = 0; n <= 6; n++) {
      const name = `${h.name}.S${n}`;
      const [x, z] = point(name);
      const [ci, cj] = cell(x, z);
      said.set(key(ci, cj), O.levels[name] ?? 0);
      named.set(name, O.levels[name] ?? 0);
    }
    for (let n = 0; n < 6; n++) {
      const name = `${h.name}.V${n}`;
      const [x, z] = point(name);
      const [ci, cj] = cell(x, z);
      const k = key(ci, cj);
      if (O.levels[name] != null || !said.has(k)) said.set(k, O.levels[name] ?? said.get(k) ?? 0);
    }
  }
  for (const h of frame.hexes) {
    for (let n = 0; n < 6; n++) {
      const name = `${h.name}.V${n}`;
      const [x, z] = point(name);
      const [ci, cj] = cell(x, z);
      named.set(name, said.get(key(ci, cj)) ?? 0);
    }
  }
  const levelOf = (i: number, j: number): number => {
    const k = key(i, j);
    const have = said.get(k);
    if (have != null) return have;
    let v = 0;
    if (!onBoard((i + j) * hx, (i - j) * hz)) {
      let sum = 0;
      let n = 0;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]] as const) {
        const w = said.get(key(i + di, j + dj));
        if (w != null && hexAt((i + di + j + dj) * hx, (i + di - j - dj) * hz)) {
          sum += w;
          n++;
        }
      }
      v = n ? sum / n : 0;
    }
    said.set(k, v);
    return v;
  };
  const fall = (d: number): number => 1 - smooth(R0, R1, d);
  const bank = (x: number, z: number): number => {
    const u = x / hx;
    const v = z / hz;
    const fi = (u + v) / 2;
    const fj = (u - v) / 2;
    const i0 = Math.floor(fi);
    const j0 = Math.floor(fj);
    const a = fi - i0;
    const b = fj - j0;
    const corners: readonly (readonly [number, number])[] = a + b < 1
      ? [[i0, j0], [i0 + 1, j0], [i0, j0 + 1]]
      : [[i0 + 1, j0 + 1], [i0 + 1, j0], [i0, j0 + 1]];
    let sum = 0;
    let weight = 0;
    for (const [i, j] of corners) {
      const w = fall(Math.hypot(x - (i + j) * hx, z - (i - j) * hz));
      sum += w * levelOf(i, j);
      weight += w;
    }
    return weight > 1e-9 ? sum / weight : 0;
  };

  // ---------- terraces and flights ----------
  const terraces: ResolvedTerrace[] = O.terraces.map((t) => {
    const points = t.points.map(point);
    return {
      name: t.name,
      level: t.level,
      points,
      box: [Math.min(...points.map((p) => p[0])), Math.max(...points.map((p) => p[0])), Math.min(...points.map((p) => p[1])), Math.max(...points.map((p) => p[1]))],
    };
  });
  const inside = (t: ResolvedTerrace, x: number, z: number): boolean => {
    if (x < t.box[0] || x > t.box[1] || z < t.box[2] || z > t.box[3]) return false;
    let odd = false;
    for (let i = 0, j = t.points.length - 1; i < t.points.length; j = i++) {
      const [xi, zi] = t.points[i] as [number, number];
      const [xj, zj] = t.points[j] as [number, number];
      if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) odd = !odd;
    }
    return odd;
  };
  const paved = (x: number, z: number): ResolvedTerrace | null => {
    let on: ResolvedTerrace | null = null;
    for (const t of terraces) if (inside(t, x, z)) on = t;
    return on;
  };
  const flights: ResolvedFlight[] = O.flights.map((f) => {
    const from = point(f.from);
    const to = point(f.to);
    const run = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const along: [number, number] = [(to[0] - from[0]) / run, (to[1] - from[1]) / run];
    return {
      ...f,
      from,
      to,
      run,
      along,
      across: [-along[1], along[0]],
      tread: run / (f.risers - 1),
      riser: (f.high - f.low) / f.risers,
    };
  });
  const onFlight = (x: number, z: number): ResolvedFlight | null => {
    for (const f of flights) {
      const dx = x - f.from[0];
      const dz = z - f.from[1];
      const u = dx * f.along[0] + dz * f.along[1];
      const s = dx * f.across[0] + dz * f.across[1];
      if (u >= 0 && u <= f.run && Math.abs(s) <= f.width / 2) return f;
    }
    return null;
  };
  const stepAt = (f: ResolvedFlight, x: number, z: number): number =>
    f.low + f.riser * Math.min(f.risers, Math.floor(((x - f.from[0]) * f.along[0] + (z - f.from[1]) * f.along[1]) / f.tread + 1e-6) + 1);

  const mounds = O.mounds.map((m) => ({ ...m, at: point(m.at) }));
  const spots = frame.spots.filter((s) => s.hex.role === "landmark");
  const pods = frame.pods.filter((p) => p.hex.role === "landmark");
  const heaped = (x: number, z: number): number => {
    let h = 0;
    for (const m of mounds) {
      const d = Math.hypot(x - m.at[0], z - m.at[1]);
      if (d < m.radius) h += m.height * (1 - smooth(0, m.radius, d)) * (0.8 + 0.4 * N.fbm(x * 0.9 + 3, z * 0.9, 2));
    }
    if (h <= 0) return 0;
    let room = Infinity;
    for (const s of spots) room = Math.min(room, Math.hypot(x - s.x, z - s.z) - clear - 0.15);
    for (const p of pods) room = Math.min(room, Math.hypot(x - p.x, z - p.z) - 0.5);
    return h * smooth(0, 0.8, room);
  };
  const micro = (x: number, z: number): number => O.micro[0] * N.fbm(x * 0.4, z * 0.4, 3) + O.micro[1] * N.fbm(x * 2.2, z * 2.2, 2);

  const raw = (x: number, z: number): number => {
    const f = onFlight(x, z);
    if (f) return stepAt(f, x, z) - 0.06;
    const t = paved(x, z);
    return t ? t.level + 0.35 * micro(x, z) : bank(x, z) + heaped(x, z) + micro(x, z);
  };
  const settle = (line: number): number => smooth(0.03, 0.6, line);
  const height = (x: number, z: number): number => {
    const h = hexAt(x, z);
    if (!h || h.role === "inner") return 0;
    if (h.role === "middle") return micro(x, z) * settle(Math.min(away(FOREIGN, x, z), away(OPEN, x, z), away(STONE, x, z)));
    const y = raw(x, z) * settle(Math.min(away(FOREIGN, x, z), away(OPEN, x, z)));
    return Math.max(0, Math.min(y, O.rim.steep * Math.max(0, away(RIM, x, z) - O.rim.sill)));
  };

  const rad = Math.PI / 180;
  const az = O.sun.azimuth * rad - frame.turn;
  const el = O.sun.elevation * rad;
  const toSun: [number, number, number] = [Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)];

  const check = (): string[] => checkRuinsLand(frame, height, clear);

  return { height, raw, bank, paved, onFlight, terraces, flights, level: (name) => named.get(name) ?? 0, onBoard, toSun, check, clamp01 };
}
