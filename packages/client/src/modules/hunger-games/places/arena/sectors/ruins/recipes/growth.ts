import type * as THREE from "three";
import { paintGeometry, type PaintOut, type PaintPoint } from "../../../../../../../stage/kit/land/recipes/land.ts";
import { clamp01, lerp, smooth, type Noise } from "../../../../../../../stage/kit/land/recipes/noise.ts";
import type { MasonryPaintPoint } from "../../../../../../../stage/kit/nature/recipes/masonry.ts";
import { rockShape } from "../../../../../../../stage/kit/nature/recipes/rock.ts";
import { tuftShape } from "../../../../../../../stage/kit/nature/recipes/tuft.ts";
import { range, type Random } from "../../../../../../../stage/kit/rng.ts";
import { stand, type PlotLayer } from "../../../../../board/recipes/plots.ts";
import type { FrameHex, SectorFrame } from "../../../../../board/recipes/sector-frame.ts";
import type { SectorPlotCollector } from "../../../../../board/recipes/sector-plots.ts";
import type { RuinConfig, RuinsMaterialKey } from "./config.ts";
import type { RuinsFootprint } from "./footprint.ts";
import type { RuinsLand } from "./land-spec.ts";
import type { LooseBlock } from "./rubble.ts";
import type { StoneworkStore } from "./structures.ts";

/**
 * Ground-level scatter for the ruins sector: dry grass tufts, boulders, and loose rubble stones.
 */

/** Populates dry golden grass tufts, boulders, and loose rubble stones across all six hexes. */
export function populateGrowth({
  O, frame, land, N, things, store, footprint, loose, stonePaint, ruin3, way, inner, stoneAt, r, rseed, somewhere,
}: {
  readonly O: RuinConfig;
  readonly frame: SectorFrame;
  readonly land: RuinsLand;
  readonly N: Noise;
  readonly things: SectorPlotCollector<RuinsMaterialKey>;
  readonly store: StoneworkStore;
  readonly footprint: RuinsFootprint;
  readonly loose: readonly LooseBlock[];
  readonly stonePaint: (out: PaintOut, at: Readonly<MasonryPaintPoint>) => void;
  readonly ruin3: readonly FrameHex[];
  readonly way: readonly FrameHex[];
  readonly inner: FrameHex;
  readonly stoneAt: (x: number, z: number) => number;
  readonly r: Random;
  readonly rseed: () => number;
  readonly somewhere: (h: FrameHex) => [number, number];
}): void {
  const C = O.colors;
  const { away, hexAt, point } = frame;
  const { RIM, FOREIGN, OPEN } = frame.edges;
  const { height } = land;
  const { laid } = store;
  const { dustAt, isFlagged, may, onFlag, shelves } = footprint;

  const slope = (x: number, z: number, e = 0.2): number => Math.hypot(height(x + e, z) - height(x - e, z), height(x, z + e) - height(x, z - e)) / (2 * e);

  const rockPaint = (out: PaintOut, at: Readonly<PaintPoint>, tone: number): void => {
    stonePaint(out, { ...at, tone, edge: 0, kind: "fallen", loose: true, block: null });
  };
  const quarry: THREE.BufferGeometry[] = [];
  const addStone = (x: number, z: number, across: number, { layer = "minor" as PlotLayer, sink = 0.12 } = {}) => {
    if (quarry.length < 14) quarry.push(rockShape({ seed: rseed(), detail: across > 0.3 ? 2 : 1, cuts: 8 + Math.floor(r() * 5), keep: [0.42, 0.8], rough: 0.08 }));
    const g = quarry[Math.floor(r() * quarry.length)] as THREE.BufferGeometry;
    const stoodAt = stand(g, {
      at: [x, height(x, z) - across * sink, z],
      turn: r() * 6.28,
      lean: [range(r, -0.2, 0.2), range(r, -0.2, 0.2)],
      scale: [across * range(r, 0.8, 1.3), across * range(r, 0.5, 0.9), across * range(r, 0.8, 1.3)],
    });
    return things.add(x, z, "stone", paintGeometry(stoodAt, (out, at) => rockPaint(out, at, 0.3)), { layer, reach: across * 0.6 });
  };
  const addTuft = (x: number, z: number, big = 1, green = 0, blades = 16): void => {
    const tip: [number, number, number] = [lerp(C.straw[0], C.blade[0], green), lerp(C.straw[1], C.blade[1], green), lerp(C.straw[2], C.blade[2], green)];
    const shape = tuftShape({ seed: rseed(), blades: Math.round(blades * range(r, 0.8, 1.25)), height: range(r, 0.24, 0.52) * big, spread: range(r, 0.2, 0.4) * big, width: 0.013 * (blades < 18 ? 1.25 : 1), root: C.root, tip });
    things.add(x, z, "grass", stand(shape, { at: [x, height(x, z) - 0.015, z], turn: r() * 6.28 }), { reach: 0.28 * big, shadow: false });
    shape.dispose();
  };
  const tuftOk = (x: number, z: number): boolean => may(x, z, 0.28) && !land.onFlight(x, z) && !(isFlagged(x, z) && onFlag(x, z, 0.06)) && slope(x, z) < 0.95;
  const shows = (x: number, z: number): number => {
    const on = land.paved(x, z);
    if (on) return on.name === "the platform" ? 0.22 : 0.4;
    let w = away(OPEN, x, z) < 4.4 ? 1 : 0.55;
    if (away(RIM, x, z) < 3.4) w = Math.min(w, 0.28);
    if (dustAt(x, z) > 0.6) w *= 0.45;
    return w;
  };

  for (const h of ruin3) {
    for (let made = 0, tries = 0; made < O.growth.landmark && tries < O.growth.landmark * 16; tries++) {
      const [x, z] = somewhere(h);
      if (hexAt(x, z) !== h || !tuftOk(x, z) || things.room(x, z) < 0.3) continue;
      const w = shows(x, z);
      if (r() > w || r() > 0.5 + 0.9 * N.fbm(x * 0.33 + 5, z * 0.33, 2)) continue;
      addTuft(x, z, 1 + 0.3 * dustAt(x, z), clamp01(0.2 + 0.5 * dustAt(x, z) + 0.6 * N.fbm(x * 0.4 + 9, z * 0.4 + 31, 2)), w > 0.9 ? 22 : 13);
      made++;
    }
    for (let made = 0, tries = 0; made < O.growth.stones.landmark && tries < 1400; tries++) {
      const [x, z] = somewhere(h);
      const across = range(r, 0.07, 0.26) * (r() < 0.12 ? 1.8 : 1);
      if (hexAt(x, z) !== h || !may(x, z, across * 0.6) || things.room(x, z) < across || land.onFlight(x, z) || r() > 0.25 + dustAt(x, z)) continue;
      addStone(x, z, across);
      made++;
    }
  }

  for (const b of O.boulders) {
    const [x, z] = point(b.at);
    if (!may(x, z, b.size * 0.5) || things.room(x, z) < b.size * 0.5) {
      console.warn(`ruins: the boulder at ${x.toFixed(1)}, ${z.toFixed(1)} may not lie there (a slot's clear disc, a pod's place, the stonework, another sector's line)`);
      continue;
    }
    const g = rockShape({ seed: rseed(), detail: 3, cuts: 12, keep: [0.5, 0.84], rough: 0.12 });
    things.add(
      x, z, "stone",
      paintGeometry(stand(g, { at: [x, height(x, z) - b.size * 0.14, z], turn: r() * 6.28, lean: [range(r, -0.15, 0.15), range(r, -0.15, 0.15)], scale: [b.size * range(r, 0.9, 1.25), b.size * range(r, 0.6, 0.85), b.size * range(r, 0.9, 1.25)] }), (out, at) => rockPaint(out, at, -0.2)),
      { layer: "major", reach: -9 },
    );
    g.dispose();
    for (let i = 0; i < 3; i++) {
      const a = r() * 6.28;
      const d = b.size * range(r, 0.6, 1.1);
      const sx = x + Math.cos(a) * d;
      const sz = z + Math.sin(a) * d;
      const across = b.size * range(r, 0.12, 0.3);
      if (may(sx, sz, across * 0.6) && things.room(sx, sz) > across) addStone(sx, sz, across);
    }
  }

  for (const { x, z, block, heap } of loose) {
    for (let i = 0; i < (heap ? 5 : 2); i++) {
      const a = r() * 6.28;
      const d = (block.reach ?? 0.5) * range(r, 0.9, heap ? 2.2 : 1.7);
      const sx = x + Math.cos(a) * d;
      const sz = z + Math.sin(a) * d;
      const across = range(r, 0.08, 0.24);
      if (may(sx, sz, across * 0.6) && (hexAt(sx, sz)?.role === "landmark" || things.room(sx, sz) > across) && !land.onFlight(sx, sz)) addStone(sx, sz, across);
    }
  }

  for (const s of shelves) {
    if (s.hex.role !== "landmark") continue;
    const Q = O.growth.bench;
    const n = Q[0] + Math.floor(r() * (Q[1] - Q[0] + 1));
    for (let i = 0; i < n; i++) {
      const a = r() * 6.28;
      const d = range(r, 0.1, 1.0);
      const x = s.x + Math.cos(a) * d;
      const z = s.z + Math.sin(a) * d;
      if (tuftOk(x, z)) addTuft(x, z, 0.85, 0.3 * r(), 13);
    }
    for (let i = 0; i < 2; i++) {
      const a = r() * 6.28;
      const d = range(r, 0.1, 0.8);
      const x = s.x + Math.cos(a) * d;
      const z = s.z + Math.sin(a) * d;
      if (may(x, z, 0.1)) addStone(x, z, range(r, 0.06, 0.16));
    }
  }

  for (const h of way) {
    for (let made = 0, tries = 0; made < O.growth.middle && tries < O.growth.middle * 14; tries++) {
      const [x, z] = somewhere(h);
      if (hexAt(x, z) !== h || !tuftOk(x, z)) continue;
      if (r() > 0.42 + 0.9 * N.fbm(x * 0.33 + 5, z * 0.33, 2) + 0.5 * dustAt(x, z) - 0.25 * smooth(3, 11, away(OPEN, x, z))) continue;
      addTuft(x, z, (isFlagged(x, z) ? 0.6 : 0.9) + 0.4 * dustAt(x, z), clamp01((isFlagged(x, z) ? 0.5 : 0.1) + 0.5 * dustAt(x, z) + 0.5 * N.fbm(x * 0.4 + 9, z * 0.4 + 31, 2)), 19);
      made++;
    }
    for (let made = 0, tries = 0; made < O.growth.stones.middle && tries < 1400; tries++) {
      const [x, z] = somewhere(h);
      const across = range(r, 0.06, 0.2);
      if (hexAt(x, z) !== h || !may(x, z, across * 0.6) || r() > 0.3 + dustAt(x, z)) continue;
      addStone(x, z, across);
      made++;
    }
  }

  for (const b of laid) {
    if (b.kind !== "flag" || r() > O.growth.joints) continue;
    const q = b.p.slice(4);
    const i = Math.floor(r() * 4);
    const t = r();
    const q0 = q[0] as [number, number, number];
    const q2 = q[2] as [number, number, number];
    const qa = q[i] as [number, number, number];
    const qb = q[(i + 1) % 4] as [number, number, number];
    const cx = (q0[0] + q2[0]) / 2;
    const cz = (q0[2] + q2[2]) / 2;
    let x = lerp(qa[0], qb[0], t);
    let z = lerp(qa[2], qb[2], t);
    const out = Math.hypot(x - cx, z - cz) || 1;
    x += ((x - cx) / out) * 0.05;
    z += ((z - cz) / out) * 0.05;
    const h = hexAt(x, z);
    if (!h || !may(x, z, 0.16) || things.room(x, z) < 0.2 || onFlag(x, z, 0) || land.onFlight(x, z)) continue;
    addTuft(x, z, range(r, 0.4, 0.62), 0.6, 9);
  }

  for (let made = 0, tries = 0; made < O.growth.inner && tries < 1500; tries++) {
    const [x, z] = somewhere(inner);
    if (hexAt(x, z) === inner && may(x, z, 0.3) && stoneAt(x, z) < 0.45 && away(FOREIGN, x, z) > 1.5) { addTuft(x, z, 0.75); made++; }
  }
  for (let made = 0, tries = 0; made < O.growth.stones.inner && tries < 1500; tries++) {
    const [x, z] = somewhere(inner);
    const across = range(r, 0.08, 0.22);
    if (hexAt(x, z) === inner && may(x, z, across) && stoneAt(x, z) < 0.85 && away(FOREIGN, x, z) > 1.5) { addStone(x, z, across, { sink: 0.04 }); made++; }
  }

  for (const g of quarry) g.dispose();
}
