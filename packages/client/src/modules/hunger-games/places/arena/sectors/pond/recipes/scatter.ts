import { smooth, type makeNoise } from "../../../../../../../stage/kit/land/recipes/noise.ts";
import { range } from "../../../../../../../stage/kit/rng.ts";
import type { FrameHex, SectorFrame } from "../../../../../board/recipes/sector-frame.ts";
import type { SectorPlotCollector } from "../../../../../board/recipes/sector-plots.ts";
import type { MereConfig, PondMaterialKey } from "./config.ts";
import type { PondLand } from "./land-spec.ts";
import type { PondPainters } from "./paint.ts";
import type { PondPlacement } from "./placement.ts";
import type { PondPlants } from "./plants.ts";
import type { PondRocks } from "./rocks.ts";
import type { TreeState } from "./trees.ts";

/**
 * Scatters small stones, moss cushions, heather, ferns, rushes, tufts, litter, and shrubs across landmark, middle, and inner hexes.
 */

/** Inputs for scattering ground cover across landmark, middle, and inner hexes. */
export interface PondScatterInputs {
  readonly O: MereConfig;
  readonly F: SectorFrame;
  readonly N: ReturnType<typeof makeNoise>;
  readonly land: PondLand;
  readonly pond3: readonly FrameHex[];
  readonly meadow: readonly FrameHex[];
  readonly inner: FrameHex;
  readonly things: SectorPlotCollector<PondMaterialKey>;
  readonly painters: PondPainters;
  readonly place: PondPlacement;
  readonly rocks: PondRocks;
  readonly trees: readonly TreeState[];
  readonly plants: PondPlants;
  readonly stoneAt: (x: number, z: number) => number;
}

/** Populates per-hex ground cover across landmark, slot, meadow, puddle-ring, and inner Capitol hexes. */
export function scatterGroundCover({ O, F, N, land, pond3, meadow, inner, things, painters, place, rocks, trees, plants, stoneAt }: PondScatterInputs): void {
  const { away, hexAt } = F;
  const { FOREIGN, OPEN, STONE } = F.edges;
  const height = land.height;
  const W = land.level;
  const { lush, heath } = painters;
  const { r, clear, EYE, said2, somewhere, lie, may, hides, offView, lowEnough } = place;
  const { addRock, addCushion } = rocks;
  const { bushes, addFern, addHeather, addTuft, addRush, addLitter, addBush } = plants;

  for (const h of pond3) {
    const Q = O.landmark;
    for (let made = 0, tries = 0; made < Q.bed && tries < Q.bed * 20; tries++) {
      const [x, z] = somewhere(h);
      const s = lie(x, z);
      if (hexAt(x, z) !== h || s.depth < 0.03 || s.rock > 0.3 || F.podRoom(x, z) < 0.5 || r() > 0.35 + 0.65 * smooth(0.9, 0.1, s.depth)) continue;
      const across = range(r, 0.1, 0.32) * (r() < 0.12 ? 1.7 : 1) * Math.min(1, 0.5 + s.depth * 4);
      addRock(x, z, across, { squat: 0.8, sink: 0.2, reach: across * 0.5 });
      made++;
    }
    for (let made = 0, tries = 0; made < Q.stones && tries < Q.stones * 20; tries++) {
      const [x, z] = somewhere(h);
      const across = range(r, 0.06, 0.24) * (r() < 0.1 ? 2 : 1);
      if (hexAt(x, z) !== h || !may(x, z, across * 0.6) || things.room(x, z) < across * 0.6 || (across > 0.14 && offView(x, z) < 0.15) || r() > 0.2 + Math.exp(-Math.abs(said2.shore + 0.4) / 0.8)) continue;
      addRock(x, z, across);
      made++;
    }
    for (let made = 0, tries = 0; made < Q.heather && tries < Q.heather * 20; tries++) {
      const [x, z] = somewhere(h);
      if (hexAt(x, z) !== h || !may(x, z, 0.4) || things.room(x, z) < 0.5 || said2.shore > -0.5 || offView(x, z) < 0.2 || r() > heath(x, z) || !lowEnough(x, z, 0.4)) continue;
      addHeather(x, z);
      made++;
    }
    for (let made = 0, tries = 0; made < Q.ferns && tries < Q.ferns * 20; tries++) {
      const [x, z] = somewhere(h);
      const scale = range(r, 0.6, 1.25);
      if (hexAt(x, z) !== h || !may(x, z, 0.95 * scale) || things.room(x, z) < 0.95 * scale || said2.shore > -0.25 || offView(x, z) < 0.5 || !lowEnough(x, z, 0.5 * scale)) continue;
      const shelter = Math.max(...trees.map((t) => Math.exp(-(((x - t.x) ** 2 + (z - t.z) ** 2) / 3))), smooth(0.15, 0.7, land.sample(x, z).rise));
      if (r() > 0.12 + 0.88 * shelter || hides(x, z, 0.4, height(x, z) + 0.55 * scale)) continue;
      addFern(x, z, scale);
      made++;
    }
    for (let made = 0, tries = 0; made < Q.rushes && tries < Q.rushes * 30; tries++) {
      const [x, z] = somewhere(h);
      const s = lie(x, z);
      if (hexAt(x, z) !== h || s.depth > 0.14 || s.shore < -0.5 || s.rock > 0.2 || things.room(x, z) < 0.4 || F.podRoom(x, z) < 0.2 || away(FOREIGN, x, z) < 0.5 || offView(x, z) < 0.25 || hides(x, z, 0.3, Math.max(height(x, z), W) + 0.6) || !lowEnough(x, z, 0.5)) continue;
      addRush(x, z);
      made++;
    }
    for (let made = 0, tries = 0; made < Q.tufts && tries < Q.tufts * 20; tries++) {
      const [x, z] = somewhere(h);
      if (hexAt(x, z) !== h || !may(x, z, 0.25) || things.room(x, z) < 0.3 || offView(x, z) < 0.1 || r() > 0.25 + 0.75 * lush(x, z, h)) continue;
      addTuft(x, z);
      made++;
    }
    for (let made = 0, tries = 0; made < Q.cushions && tries < Q.cushions * 20; tries++) {
      const [x, z] = somewhere(h);
      const across = range(r, 0.25, 0.75);
      if (hexAt(x, z) !== h || !may(x, z, across * 0.7) || things.room(x, z) < across * 0.7 || said2.shore > -0.3) continue;
      addCushion(x, z, across);
      made++;
    }
    for (let made = 0, tries = 0; made < Q.shrubs && tries < 200; tries++) {
      const [x, z] = somewhere(h);
      if (hexAt(x, z) !== h || !may(x, z, 0.5) || things.room(x, z) < 0.9 || said2.shore > -0.6 || away(OPEN, x, z) < 2.2 || offView(x, z) < 0.8 || hides(x, z, 0.8, height(x, z) + 2.4) || bushes.some((b) => Math.hypot(b[0] - x, b[1] - z) < 1.6)) continue;
      if (addBush(x, z, range(r, 1.3, 2.1))) made++;
    }
  }

  for (const s of land.places.filter((p) => p.kind === "isle")) {
    for (let i = 0; i < 16; i++) {
      const a = r() * 6.28;
      const d = clear + range(r, 0.08, 0.4);
      const x = s.x + Math.cos(a) * d;
      const z = s.z + Math.sin(a) * d;
      if (things.room(x, z) > 0.4 && !hides(x, z, 0.3, W + 0.6) && lie(x, z).depth < 0.12) addRush(x, z, range(r, 0.7, 1.1));
    }
    for (let i = 0; i < 9; i++) {
      const a = r() * 6.28;
      const d = range(r, 0.1, 0.8);
      addTuft(s.x + Math.cos(a) * d, s.z + Math.sin(a) * d);
    }
  }

  for (const s of land.places.filter((p) => p.kind === "dry")) {
    const Q = O.slot;
    const count = ([a, b]: readonly [number, number]): number => a + Math.floor(r() * (b - a + 1));
    const near = (): [number, number] => {
      const a = r() * 6.28;
      const d = range(r, 0.12, 0.78);
      return [s.x + Math.cos(a) * d, s.z + Math.sin(a) * d];
    };
    for (let i = count(Q.tufts); i > 0; i--) { const [x, z] = near(); if (may(x, z, 0)) addTuft(x, z); }
    for (let i = count(Q.stones); i > 0; i--) { const [x, z] = near(); if (may(x, z, 0)) addRock(x, z, range(r, 0.06, 0.2)); }
    for (let i = count(Q.heather); i > 0; i--) { const [x, z] = near(); if (may(x, z, 0) && (s.rise > 0.2 || heath(x, z) > 0.4)) addHeather(x, z, range(r, 0.7, 1.1)); }
    for (let i = count(Q.ferns); i > 0; i--) { const [x, z] = near(); if (may(x, z, 0) && s.rise > 0.2) addFern(x, z, range(r, 0.5, 0.85)); }
  }

  for (const h of meadow) {
    const Q = O.middle;
    for (let made = 0, tries = 0; made < Q.tufts && tries < Q.tufts * 20; tries++) { const [x, z] = somewhere(h); if (hexAt(x, z) === h && may(x, z, 0.28) && offView(x, z) > 0.1 && r() < 0.2 + 0.8 * lush(x, z, h)) { addTuft(x, z); made++; } }
    for (let made = 0, tries = 0; made < Q.heather && tries < Q.heather * 30; tries++) { const [x, z] = somewhere(h); const scale = range(r, 0.5, 0.95); if (hexAt(x, z) === h && may(x, z, 0.45) && offView(x, z) > 0.25 && r() < 0.15 + heath(x, z) && lowEnough(x, z, 0.36 * scale)) { addHeather(x, z, scale); made++; } }
    for (let made = 0, tries = 0; made < Q.cushions && tries < Q.cushions * 20; tries++) { const [x, z] = somewhere(h); const across = range(r, 0.25, 0.7); if (hexAt(x, z) === h && may(x, z, across * 0.7) && lush(x, z, h) > 0.4) { addCushion(x, z, across); made++; } }
    for (let made = 0, tries = 0; made < Q.ferns && tries < Q.ferns * 30; tries++) { const [x, z] = somewhere(h); if (hexAt(x, z) === h && may(x, z, 0.9) && offView(x, z) > 0.5 && lowEnough(x, z, 0.4)) { addFern(x, z, range(r, 0.5, 0.95)); made++; } }
    for (let made = 0, tries = 0; made < Q.stones && tries < Q.stones * 20; tries++) { const [x, z] = somewhere(h); const across = range(r, 0.05, 0.2); if (hexAt(x, z) === h && may(x, z, across * 0.6) && (across < 0.12 || offView(x, z) > 0.15)) { addRock(x, z, across); made++; } }
    for (let made = 0, tries = 0; made < Q.rushes && tries < Q.rushes * 30; tries++) { const [x, z] = somewhere(h); if (hexAt(x, z) === h && may(x, z, 0.4) && offView(x, z) > 0.25 && r() < smooth(0.2, 0.55, N.fbm(x * 0.5 + 7, z * 0.5 + 31, 3)) && lowEnough(x, z, 0.5)) { addRush(x, z, range(r, 0.7, 1.1), height(x, z)); made++; } }
    for (let made = 0, tries = 0; made < Q.litter && tries < 200; tries++) { const [x, z] = somewhere(h); if (hexAt(x, z) === h && may(x, z, 0.3)) { addLitter(x, z, 4, 0.3); made++; } }
  }

  for (const p of land.puddles) {
    for (let i = 0; i < O.middle.ring; i++) {
      const far = Math.atan2(p.z - EYE[2], p.x - EYE[0]);
      const a = far + range(r, -1.9, 1.9);
      const d = p.radius * range(r, 0.95, 1.3);
      const x = p.x + Math.cos(a) * d;
      const z = p.z + Math.sin(a) * d;
      if (hexAt(x, z)?.role === "middle" && things.room(x, z) > 0.4 && F.podRoom(x, z) > 0.2 && away(FOREIGN, x, z) > 0.5 && land.puddleAt(x, z) < 0.12) {
        addRush(x, z, range(r, 0.8, 1.3), height(x, z));
      }
    }
  }

  {
    const Q = O.inner;
    const onTurf = (x: number, z: number): boolean => stoneAt(x, z) < 0.5;
    for (let made = 0, tries = 0; made < Q.tufts && tries < 3000; tries++) { const [x, z] = somewhere(inner); if (hexAt(x, z) === inner && may(x, z, 0.25) && onTurf(x, z)) { addTuft(x, z, range(r, 0.6, 1)); made++; } }
    for (let made = 0, tries = 0; made < Q.ferns && tries < 3000; tries++) { const [x, z] = somewhere(inner); if (hexAt(x, z) === inner && may(x, z, 0.65) && stoneAt(x, z) < 0.35) { addFern(x, z, range(r, 0.5, 0.7)); made++; } }
    for (let made = 0, tries = 0; made < Q.litter && tries < 3000; tries++) { const [x, z] = somewhere(inner); if (hexAt(x, z) === inner && may(x, z, 0.3) && away(STONE, x, z) < 7 && away(FOREIGN, x, z) > 1.5) { addLitter(x, z, 1 + Math.floor(r() * 3), 0.25); made++; } }
    for (let made = 0, tries = 0; made < Q.stones && tries < 3000; tries++) { const [x, z] = somewhere(inner); const across = range(r, 0.03, 0.07); if (hexAt(x, z) === inner && may(x, z, across) && stoneAt(x, z) < 0.8) { addRock(x, z, across); made++; } }
  }
}
