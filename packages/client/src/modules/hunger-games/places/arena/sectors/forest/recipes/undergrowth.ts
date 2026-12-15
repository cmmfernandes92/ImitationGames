import type * as THREE from "three";
import { lerp, smooth } from "../../../../../../../stage/kit/land/recipes/noise.ts";
import { fernShape } from "../../../../../../../stage/kit/nature/recipes/fern.ts";
import { litterShape } from "../../../../../../../stage/kit/nature/recipes/litter.ts";
import { tuftShape } from "../../../../../../../stage/kit/nature/recipes/tuft.ts";
import { range, type Random } from "../../../../../../../stage/kit/rng.ts";
import { stand } from "../../../../../board/recipes/plots.ts";
import type { SectorPlotCollector } from "../../../../../board/recipes/sector-plots.ts";
import type { ForestBrook } from "./brook.ts";
import type { ForestMaterialKey, WoodConfig } from "./config.ts";
import type { ForestFeatureTools } from "./features.ts";
import { somewhere, type ForestFrame, type LocalHex } from "./layout.ts";
import type { ForestPlan, ForestTerrain } from "./terrain.ts";

/** Ferns, grass tufts, stones, and needle litter across landmark, middle, landing, and inner hexes. */

export interface ForestUndergrowthContext {
  readonly options: WoodConfig;
  readonly seed: number;
  readonly r: Random;
  readonly layout: ForestFrame;
  readonly brook: ForestBrook;
  readonly plan: ForestPlan;
  readonly terrain: ForestTerrain;
  readonly features: ForestFeatureTools;
  readonly things: SectorPlotCollector<ForestMaterialKey>;
  readonly stoneAt: (x: number, z: number) => number;
}

/** Populates ferns, tufts, stones, and needle litter across all six hexes into `things`. */
export function populateForestUndergrowth(ctx: ForestUndergrowthContext): void {
  const { options: O, seed, r, layout, brook, plan, terrain, features, things, stoneAt } = ctx;
  const C = O.colors;
  const G = O.giant;
  const { wood, edge, inner, landings, STONE, away, hexAt, depth } = layout;
  const { pts, dry } = brook;
  const { pines, blocks } = plan;
  const { height, lush } = terrain;
  const { may, addRock } = features;

  const shelter: readonly [number, number][] = [
    ...pines.map((p): [number, number] => [p.x, p.z]),
    ...blocks.map((b): [number, number] => [b.x, b.z]),
    ...O.middle.pines.map((p): [number, number] => [p[0], p[1]]),
    ...O.middle.rocks.map((rk): [number, number] => [rk[0], rk[1]]),
    ...(O.middle.stump ? [O.middle.stump.at] : []),
    ...(O.middle.log ? [O.middle.log.from] : []),
    ...Array.from({ length: 6 }, (_, i): [number, number] => [lerp(G.butt[0], G.top[0], i / 5), lerp(G.butt[1], G.top[1], i / 5)]),
    ...pts.filter((_, i) => i % 24 === 0).map((p): [number, number] => [p.x, p.z]),
  ];
  const sheltered = (x: number, z: number): number => {
    let most = 0;
    for (const s of shelter) {
      const q = (x - s[0]) ** 2 + (z - s[1]) ** 2;
      if (q < 12) most = Math.max(most, Math.exp(-q / 2.2));
    }
    return most;
  };
  const fernKinds = Array.from({ length: 6 }, (_, i) => fernShape({ seed: seed + i, fronds: 8 + (i % 4), length: 0.8, width: 0.3, droop: 0.8 + 0.12 * i }));
  const addFern = (x: number, z: number, scale: number) =>
    things.add(x, z, "fernLeaf", stand(fernKinds[Math.floor(r() * fernKinds.length)] as THREE.BufferGeometry, { at: [x, height(x, z) - 0.02, z], turn: r() * 6.28, scale }), { reach: 0.55 * scale });
  const addTuft = (x: number, z: number): void => {
    const dryGrass = hexAt(x, z)?.role !== "landmark" && r() < 0.4;
    const shape = tuftShape({
      seed: Math.floor(r() * 1e6),
      blades: 14 + Math.floor(r() * 14),
      height: range(r, 0.1, 0.28),
      spread: range(r, 0.08, 0.18),
      width: 0.011,
      root: dryGrass ? [0.12, 0.09, 0.03] : [0.05, 0.085, 0.02],
      tip: dryGrass ? C.straw : C.grassTip,
    });
    things.add(x, z, "grass", stand(shape, { at: [x, height(x, z) - 0.01, z], turn: r() * 6.28 }), { reach: 0.1, shadow: false });
    shape.dispose();
  };
  const addLitter = (x: number, z: number, count: number, spread: number): void => {
    const shape = litterShape({ seed: Math.floor(r() * 1e6), count, spread, size: [0.2, 0.38] });
    things.add(x, z, "fallen", stand(shape, { at: [x, height(x, z) + 0.004, z], turn: r() * 6.28 }), { reach: spread, shadow: false });
    shape.dispose();
  };

  const grow = (h: LocalHex, Q: { readonly ferns: number; readonly clumps: number; readonly stones: number; readonly tufts: number; readonly litter: number }, { big = 1 } = {}): void => {
    const clumps: [number, number, number][] = [];
    for (let tries = 0; clumps.length < Q.clumps && tries < 900; tries++) {
      const [x, z] = somewhere(h, r);
      if (hexAt(x, z) === h && may(x, z, 0.3, { wetGap: 0.3 }) && r() < lush(x, z, h) * (0.2 + sheltered(x, z))) {
        clumps.push([x, z, range(r, 0.7, 1.5) * big]);
      }
    }
    for (let made = 0, tries = 0; clumps.length && made < Q.ferns && tries < Q.ferns * 30; tries++) {
      const c = clumps[Math.floor(r() * clumps.length)] as [number, number, number];
      const a = r() * 6.28;
      const d = Math.abs(range(r, -1, 1) + range(r, -1, 1)) * 0.75;
      const x = c[0] + Math.cos(a) * d;
      const z = c[1] + Math.sin(a) * d;
      const scale = c[2] * range(r, 0.45, 1.1) * (1 - 0.3 * d);
      if (hexAt(x, z) !== h || !may(x, z, 0.55 * scale, { wetGap: 0.25 })) continue;
      addFern(x, z, scale);
      made++;
    }
    for (let made = 0, tries = 0; made < Q.tufts && tries < Q.tufts * 20; tries++) {
      const [x, z] = somewhere(h, r);
      if (hexAt(x, z) !== h || !may(x, z, 0.1) || r() > 0.15 + lush(x, z, h)) continue;
      addTuft(x, z);
      made++;
    }
    for (let made = 0, tries = 0; made < Q.stones && tries < Q.stones * 20; tries++) {
      const [x, z] = somewhere(h, r);
      const across = range(r, 0.07, 0.28);
      if (hexAt(x, z) !== h || !may(x, z, across * 0.6, { wetGap: 0.05 })) continue;
      addRock(x, z, across);
      made++;
    }
    for (let made = 0, tries = 0; made < Q.litter && tries < Q.litter * 20; tries++) {
      const [x, z] = somewhere(h, r);
      const spread = range(r, 0.25, 0.5);
      if (hexAt(x, z) !== h || !may(x, z, spread) || Math.abs(height(x + 0.3, z) - height(x - 0.3, z)) + Math.abs(height(x, z + 0.3) - height(x, z - 0.3)) > 0.035) continue;
      addLitter(x, z, 5 + Math.floor(r() * 7), spread);
      made++;
    }
  };
  for (const h of wood) grow(h, O.landmark);
  for (const h of edge) grow(h, O.middle, { big: 0.8 });

  for (const s of landings) {
    const deep = smooth(1, 6, depth(s.x, s.z));
    const count = 2 + Math.round(3 * deep);
    for (let i = 0; i < count; i++) {
      const a = r() * 6.28;
      const d = range(r, 0.1, 0.8);
      const x = s.x + Math.cos(a) * d;
      const z = s.z + Math.sin(a) * d;
      if (dry(x, z, 0.3)) addFern(x, z, range(r, 0.5, 0.9) * (0.7 + 0.5 * deep));
    }
    for (let i = 0; i < 5; i++) {
      const a = r() * 6.28;
      const d = range(r, 0, 0.85);
      const x = s.x + Math.cos(a) * d;
      const z = s.z + Math.sin(a) * d;
      if (dry(x, z, 0.1)) addTuft(x, z);
    }
    for (let i = 0; i < 2; i++) {
      const a = r() * 6.28;
      const d = range(r, 0.2, 0.8);
      const x = s.x + Math.cos(a) * d;
      const z = s.z + Math.sin(a) * d;
      if (dry(x, z, 0.1)) addRock(x, z, range(r, 0.1, 0.26));
    }
  }

  {
    const [, creepMoss] = O.inner.creep;
    const Q = O.inner;
    const h = inner;
    for (let made = 0, tries = 0; made < Q.litter && tries < Q.litter * 30; tries++) {
      const [x, z] = somewhere(h, r);
      const spread = range(r, 0.3, 0.6);
      const bare = stoneAt(x, z);
      if (hexAt(x, z) !== h || !may(x, z, spread) || r() > 1.15 - bare * smooth(0, creepMoss + 2, away(STONE, x, z)) * 1.1) continue;
      addLitter(x, z, 4 + Math.floor(r() * 6), spread);
      made++;
    }
    const atEdge = (x: number, z: number): boolean => {
      const bare = stoneAt(x, z);
      return bare > 0.12 && bare < 0.72;
    };
    for (let made = 0, tries = 0; made < Q.ferns && tries < 600; tries++) {
      const [x, z] = somewhere(h, r);
      const scale = range(r, 0.5, 0.8);
      if (hexAt(x, z) === h && may(x, z, 0.55 * scale) && atEdge(x, z)) { addFern(x, z, scale); made++; }
    }
    for (let made = 0, tries = 0; made < Q.tufts && tries < 900; tries++) {
      const [x, z] = somewhere(h, r);
      if (hexAt(x, z) === h && may(x, z, 0.1) && stoneAt(x, z) < 0.6) { addTuft(x, z); made++; }
    }
    for (let made = 0, tries = 0; made < Q.stones && tries < 600; tries++) {
      const [x, z] = somewhere(h, r);
      const across = range(r, 0.1, 0.2);
      if (hexAt(x, z) === h && may(x, z, across) && stoneAt(x, z) < 0.5) { addRock(x, z, across); made++; }
    }
  }

  for (const g of fernKinds) g.dispose();
}
