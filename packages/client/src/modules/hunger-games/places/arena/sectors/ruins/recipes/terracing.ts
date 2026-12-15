import { clamp01, smooth, type Noise } from "../../../../../../../stage/kit/land/recipes/noise.ts";
import { flagBlocks, flightBlocks, ruinLine, stood, wallBlocks, type MasonryBlock } from "../../../../../../../stage/kit/nature/recipes/masonry.ts";
import { range, type Random } from "../../../../../../../stage/kit/rng.ts";
import type { SectorFrame } from "../../../../../board/recipes/sector-frame.ts";
import type { SectorPlotCollector } from "../../../../../board/recipes/sector-plots.ts";
import type { RuinConfig, RuinsMaterialKey } from "./config.ts";
import type { RuinsLand } from "./land-spec.ts";
import type { StoneworkStore } from "./structures.ts";

/**
 * Site stonework: curtain wall, terrace retaining walls, stair flights, and flagged paving.
 */

const DEG = Math.PI / 180;

/** Appends curtain wall, retaining walls, flights of steps, and paving flags to the stonework store. */
export function buildTerracing({
  O, frame, land, N, things, store, r, rseed,
}: {
  readonly O: RuinConfig;
  readonly frame: SectorFrame;
  readonly land: RuinsLand;
  readonly N: Noise;
  readonly things: SectorPlotCollector<RuinsMaterialKey>;
  readonly store: StoneworkStore;
  readonly r: Random;
  readonly rseed: () => number;
}): void {
  const M = O.stonework;
  const { away, hexAt, point } = frame;
  const { RIM, FOREIGN, STONE } = frame.edges;
  const { height } = land;
  const { lay } = store;

  // curtain wall
  {
    const Q = O.curtain;
    const back = Q.inset + Q.thick / 2;
    for (const run of Q.runs) {
      const a = point(`${run.hex}.V${run.edge}`);
      const b = point(`${run.hex}.V${(run.edge + 1) % 6}`);
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const dx = (b[0] - a[0]) / len;
      const dz = (b[1] - a[1]) / len;
      const side = hexAt(a[0] + (dx * len) / 2 - dz * 0.5, a[1] + (dz * len) / 2 + dx * 0.5) ? 1 : -1;
      const nx = -dz * side;
      const nz = dx * side;
      const inAt = (s: number): boolean => !!hexAt(a[0] + dx * s + nx * 0.3, a[1] + dz * s + nz * 0.3);
      const [s0, s1] = run.span ?? [inAt(-0.4) ? -(Q.inset + Q.thick) : 0, inAt(len + 0.4) ? len + Q.inset + Q.thick : len];
      const held = (s: number): number => {
        let most = 0;
        for (const d of [0.75, 1.0, 1.3]) most = Math.max(most, land.raw(a[0] + dx * s + nx * d, a[1] + dz * s + nz * d));
        return most;
      };
      const top = ruinLine(run.top, { ragged: 0.22, bites: 0.8, seed: rseed() });
      const over = (s: number): number => Math.max(0, top(Math.min(len, Math.max(0, s + s0))));
      const blocks = wallBlocks({
        bonded: true,
        ragged: (s) => (over(s) > 0.3 ? 0.85 : 0),
        length: s1 - s0,
        thick: Q.thick,
        from: -0.12,
        course: Q.course,
        long: Q.long,
        wear: M.wear * 1.1,
        cell: 0.45,
        seed: rseed(),
        height: (s) => held(s + s0) * smooth(0.03, 0.6, Math.min(away(FOREIGN, a[0] + dx * (s + s0), a[1] + dz * (s + s0)), 9)) + over(s) + 0.04,
      });
      lay(stood(blocks, { at: [a[0] + dx * s0 + nx * back, 0, a[1] + dz * s0 + nz * back], turn: Math.atan2(dz, dx) }), "ground", "the curtain wall");
    }
  }

  // retaining walls
  for (const t of land.terraces) {
    const P = t.points;
    const n = P.length;
    let twice = 0;
    for (let i = 0; i < n; i++) {
      const pi = P[i] as [number, number];
      const pj = P[(i + 1) % n] as [number, number];
      twice += pi[0] * pj[1] - pj[0] * pi[1];
    }
    for (let i = 0; i < n; i++) {
      const a = P[i] as [number, number];
      const b = P[(i + 1) % n] as [number, number];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const dx = (b[0] - a[0]) / len;
      const dz = (b[1] - a[1]) / len;
      if (away(RIM, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2) < 0.06) continue;
      const out: [number, number] = twice > 0 ? [dz, -dx] : [-dz, dx];
      const outside = (s: number): number => land.raw(a[0] + dx * s + out[0] * 0.14, a[1] + dz * s + out[1] * 0.14);
      let low = Infinity;
      let high = -Infinity;
      for (let j = 0; j <= 16; j++) {
        const g = outside((len * j) / 16);
        low = Math.min(low, g);
        high = Math.max(high, g);
      }
      const kerb = t.level - low < 0.36;
      const thick = kerb ? 0.3 : 0.46;
      const cap = t.level + 0.035;
      if (low < t.level - 0.1) {
        const rows = wallBlocksDown({ length: len, thick, cap, low: low - 0.3, foot: outside, course: M.course, long: [0.75, 1.4], wear: M.wear, cell: 0.3, seed: rseed(), gone: kerb ? 0 : 0.06, proud: kerb ? 0 : 0.1, r });
        lay(stood(rows, { at: [a[0] + out[0] * (0.03 - thick / 2), 0, a[1] + out[1] * (0.03 - thick / 2)], turn: Math.atan2(dz, dx) }), "ground", `the wall of ${t.name}`);
      }
      if (high > t.level + 0.12) {
        const top = (s: number): number => outside(s) + 0.02;
        const blocks = wallBlocks({ length: len, thick, from: t.level - 0.3, height: top, foot: () => t.level, course: M.course, long: [0.75, 1.4], wear: M.wear, cell: 0.42, seed: rseed(), over: 0.8, ragged: 0.4, bonded: true });
        lay(stood(blocks, { at: [a[0] + out[0] * (thick / 2 - 0.03), 0, a[1] + out[1] * (thick / 2 - 0.03)], turn: Math.atan2(dz, dx) }), "ground", `the bank over ${t.name}`);
      }
    }
  }

  // flights
  for (const f of land.flights) {
    const turn = Math.atan2(-f.along[0], f.along[1]);
    lay(stood(flightBlocks({ width: f.width, tread: f.tread, riser: f.riser, steps: f.risers - (f.lip ? 0 : 1), seed: rseed(), wear: M.wear, gone: f.gone ?? 0.06 }), { at: [f.from[0], f.low, f.from[1]], turn }), "ground", f.name);
    for (const side of [-1, 1]) {
      const ox = f.across[0] * side;
      const oz = f.across[1] * side;
      const edgePt: [number, number] = [f.from[0] + (ox * f.width) / 2, f.from[1] + (oz * f.width) / 2];
      const beside = (u: number): number => land.raw(edgePt[0] + f.along[0] * u + ox * 0.2, edgePt[1] + f.along[1] * u + oz * 0.2);
      const step = (u: number): number => f.low + f.riser * Math.min(f.risers - 1, Math.floor(u / f.tread + 1e-6) + 1);
      let low = Infinity;
      let need = false;
      for (let j = 0; j <= 12; j++) {
        const u = (f.run * j) / 12;
        const g = beside(u);
        low = Math.min(low, g);
        if (step(u) - g > 0.2) need = true;
      }
      if (!need) continue;
      const thick = 0.4;
      const blocks = wallBlocks({ ragged: 0, broken: 0, bonded: true, length: f.run, thick, from: low - 0.3, height: (u) => step(u) - 0.03, foot: beside, course: [0.3, 0.4], long: [0.6, 1.1], wear: M.wear, cell: 0.42, seed: rseed(), over: 0.97 });
      lay(stood(blocks, { at: [edgePt[0] - ox * (thick / 2 - 0.03), 0, edgePt[1] - oz * (thick / 2 - 0.03)], turn: Math.atan2(f.along[1], f.along[0]) }), "ground", `the side of ${f.name}`);
    }
  }

  // flags
  const flags: MasonryBlock[] = [];
  for (const p of O.paving) {
    const [x, z] = point(p.at);
    const patch = rseed() % 97;
    const blocks = flagBlocks({
      at: [x, z], turn: p.turn * DEG, length: p.length, width: p.width, height, seed: rseed(), wear: 0.034,
      level: (fx, fz) => things.room(fx, fz) < 0.15,
      keep: (fx, fz) => {
        const h = hexAt(fx, fz);
        if (!h || away(FOREIGN, fx, fz) < 0.7 || away(RIM, fx, fz) < 0.9 || land.onFlight(fx, fz) || frame.podRoom(fx, fz) < 0.25) return 0;
        if ((p.on && land.paved(fx, fz)?.name !== p.on) || (p.off && land.paved(fx, fz))) return 0;
        return clamp01(p.keep + (p.keep < 0.9 ? 1.5 : 0.5) * N.fbm(fx * 0.45 + patch, fz * 0.45, 2)) * (h.role === "inner" ? smooth(2.2, 0.4, away(STONE, fx, fz)) : 1);
      },
    });
    flags.push(...blocks);
  }
  const whole = flags.filter((b) => {
    const on = b.p.slice(4).map(([x, , z]) => land.paved(x, z));
    return on.every((t) => t === on[0]) && !b.p.slice(4).some(([x, , z]) => land.onFlight(x, z));
  });
  lay(whole, "ground", "a flag");
}

function wallBlocksDown({
  length, thick, cap, low, foot, course, long, wear, cell, seed, gone = 0, proud = 0.1, r,
}: {
  length: number;
  thick: number;
  cap: number;
  low: number;
  foot: (s: number) => number;
  course: readonly [number, number];
  long: readonly [number, number];
  wear: number;
  cell: number;
  seed: number;
  gone?: number;
  proud?: number;
  r: Random;
}): MasonryBlock[] {
  const rows: [number, number, boolean][] = [];
  let y = cap - 0.2;
  rows.push([y, cap, true]);
  while (y > low) {
    const h = range(r, course[0], course[1]);
    rows.push([y - h, y, false]);
    y -= h;
  }
  const blocks: MasonryBlock[] = [];
  rows.forEach(([y0, y1, coping], i) => {
    const band = wallBlocks({
      ragged: 0, broken: 0, shifted: 0, bonded: true, length,
      thick: coping ? thick + proud : thick,
      from: y0, height: () => y1, foot,
      course: [y1 - y0, y1 - y0],
      long: coping ? [long[0] * 1.1, long[1] * 1.2] : long,
      wear: coping ? wear * 1.4 : wear,
      cell, seed: seed + i * 13, over: 0.5,
    });
    for (const b of band) {
      if (coping && r() < gone) continue;
      b.loose = coping;
      b.string = coping;
      blocks.push(b);
    }
  });
  return blocks;
}
