import * as THREE from "three";
import { lerp, smooth, type makeNoise } from "../../../../../../../stage/kit/land/recipes/noise.ts";
import { creeperShape } from "../../../../../../../stage/kit/nature/recipes/broadleaf.ts";
import { litterShape } from "../../../../../../../stage/kit/nature/recipes/litter.ts";
import { pitcherPlantShape } from "../../../../../../../stage/kit/nature/recipes/pitcher.ts";
import type { JungleTiles } from "../../../../../../../stage/kit/recipes/jungle-atlas.ts";
import { range } from "../../../../../../../stage/kit/rng.ts";
import { stand, type PlotLayer } from "../../../../../board/recipes/plots.ts";
import type { FrameHex, SectorFrame } from "../../../../../board/recipes/sector-frame.ts";
import type { SectorPlotCollector } from "../../../../../board/recipes/sector-plots.ts";
import type { JungleMaterialKey, JungleTreeState, MawConfig } from "./config.ts";
import type { JungleLand } from "./land-types.ts";
import type { JungleFloraPools } from "./midstorey.ts";
import type { JunglePainters } from "./paint.ts";
import type { JunglePlacement } from "./placement.ts";

/**
 * Ground-level undergrowth scatter, slot rings, middle pitcher plants/rocks, and inner-hex flora/creepers.
 */

type Noise = ReturnType<typeof makeNoise>;

/** Scatters ferns, aroids, bushes, bromeliads, stones, litter, middle pitchers, and inner creepers. */
export function populateUndergrowth(
  O: MawConfig,
  N: Noise,
  F: SectorFrame,
  land: JungleLand,
  things: SectorPlotCollector<JungleMaterialKey>,
  tiles: JungleTiles,
  painters: JunglePainters,
  place: JunglePlacement,
  pools: JungleFloraPools,
  trees: readonly JungleTreeState[],
  jungle: readonly FrameHex[],
  edge: readonly FrameHex[],
  inner: FrameHex,
  stoneAt: (x: number, z: number) => number,
  r: () => number,
): void {
  const { away, hexAt, point } = F;
  const { FOREIGN, STONE } = F.edges;
  const { height, creek } = land;
  const [creepSoil, creepMoss] = O.inner.creep;

  const shelter: readonly [number, number][] = [
    ...trees.map((t): [number, number] => [t.x, t.z]),
    ...O.boulders.map((b): [number, number] => b.at),
    ...Array.from({ length: Math.floor(creek.count / 24) }, (_, i): [number, number] => [creek.x[i * 24] as number, creek.z[i * 24] as number]),
  ];
  const sheltered = (x: number, z: number): number => {
    let most = 0;
    for (const s of shelter) {
      const q = (x - s[0]) ** 2 + (z - s[1]) ** 2;
      if (q < 12) most = Math.max(most, Math.exp(-q / 2.4));
    }
    return most;
  };
  const addFern = (x: number, z: number, scale: number, layer: PlotLayer = "minor"): void => {
    place.grow(pools.any(pools.fernKinds), x, z, { y: height(x, z) - 0.02, scale, tint: pools.greens(), reach: 0.82 * scale, layer });
  };
  const addAroid = (x: number, z: number, scale: number): void => {
    place.grow(pools.any(pools.aroidKinds), x, z, { scale, tint: pools.greens(), reach: 0.85 * scale });
  };
  const addBush = (x: number, z: number, scale: number): void => {
    place.grow(pools.any(pools.bushKinds), x, z, { scale, tint: pools.greens(), reach: 0.95 * scale });
  };
  const addBrom = (x: number, z: number, scale: number): void => {
    place.grow(pools.any(pools.bromKinds), x, z, { y: height(x, z) + 0.01, scale, reach: 0.6 * scale });
  };
  const addLitter = (x: number, z: number, count: number, spread: number): void => {
    const shape = litterShape({ seed: place.rseed(), count, spread, size: [0.2, 0.42] });
    const uv = shape.attributes.uv as THREE.BufferAttribute;
    const T = tiles.litter;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, lerp(T[0], T[2], uv.getX(i)), lerp(T[1], T[3], uv.getY(i)));
    things.add(x, z, "fallen", stand(shape, { at: [x, height(x, z) + 0.004, z], turn: r() * 6.28 }), { reach: spread, shadow: false });
    shape.dispose();
  };
  const flat = (x: number, z: number, by = 0.035): boolean =>
    Math.abs(height(x + 0.3, z) - height(x - 0.3, z)) + Math.abs(height(x, z + 0.3) - height(x, z - 0.3)) < by;

  const cover = (
    h: FrameHex,
    Q: { readonly clumps: number; readonly ferns: number; readonly aroids: number; readonly bushes: number; readonly bromeliads: number; readonly stones: number; readonly litter: number },
    { big = 1 } = {},
  ): void => {
    const clumps: [number, number, number][] = [];
    for (let tries = 0; clumps.length < Q.clumps && tries < 900; tries++) {
      const [x, z] = place.somewhere(h);
      if (hexAt(x, z) === h && place.may(x, z, 0.3, { wetGap: 0.2 }) && r() < painters.lush(x, z, h) * (0.25 + sheltered(x, z))) clumps.push([x, z, range(r, 0.7, 1.5) * big]);
    }
    for (let made = 0, tries = 0; clumps.length && made < Q.ferns && tries < Q.ferns * 30; tries++) {
      const c = clumps[Math.floor(r() * clumps.length)] as [number, number, number];
      const a = r() * 6.28;
      const d = Math.abs(range(r, -1, 1) + range(r, -1, 1)) * 0.8;
      const x = c[0] + Math.cos(a) * d;
      const z = c[1] + Math.sin(a) * d;
      const scale = c[2] * range(r, 0.45, 1.1) * (1 - 0.3 * d);
      if (hexAt(x, z) !== h || !place.may(x, z, 0.82 * scale, { wetGap: 0.15 })) continue;
      addFern(x, z, scale);
      made++;
    }
    const scatter = (count: number, add: (x: number, z: number, scale: number) => void, reach: number, sizes: readonly [number, number], liking: (x: number, z: number) => number = () => 1): void => {
      for (let made = 0, tries = 0; made < count && tries < count * 25; tries++) {
        const [x, z] = place.somewhere(h);
        const scale = range(r, sizes[0], sizes[1]) * big;
        if (hexAt(x, z) !== h || !place.may(x, z, reach * scale, { wetGap: 0.12 }) || r() > liking(x, z)) continue;
        add(x, z, scale);
        made++;
      }
    };
    scatter(Q.aroids, addAroid, 0.85, [0.7, 1.5], (x, z) => 0.2 + painters.lush(x, z, h));
    scatter(Q.bushes, addBush, 0.95, [0.6, 1.3], (x, z) => 0.15 + painters.lush(x, z, h) * (0.4 + sheltered(x, z)));
    scatter(Q.bromeliads, addBrom, 0.6, [0.6, 1.3]);
    for (let made = 0, tries = 0; made < Q.stones && tries < Q.stones * 20; tries++) {
      const [x, z] = place.somewhere(h);
      const across = range(r, 0.08, 0.3);
      if (hexAt(x, z) !== h || !place.may(x, z, across * 0.8, { wetGap: -0.1 })) continue;
      place.addRock(x, z, across);
      made++;
    }
    for (let made = 0, tries = 0; made < Q.litter && tries < Q.litter * 20; tries++) {
      const [x, z] = place.somewhere(h);
      const spread = range(r, 0.3, 0.6);
      if (hexAt(x, z) !== h || !place.may(x, z, spread + (h.role === "landmark" ? 0 : 0.34)) || !flat(x, z)) continue;
      addLitter(x, z, 4 + Math.floor(r() * 6), spread);
      made++;
    }
  };
  for (const h of jungle) cover(h, O.landmark);
  for (const h of edge) cover(h, O.middle, { big: 0.8 });

  for (const s of land.slots) {
    const Q = O.slot;
    const deep = smooth(0.5, 5, land.depth(s.x, s.z));
    const some = ([a, b]: readonly [number, number]): number => a + Math.floor(r() * (b - a + 1));
    const ring = (count: number, add: (x: number, z: number, scale: number) => void, sizes: readonly [number, number]): void => {
      for (let i = 0; i < count; i++) {
        const a = r() * 6.28;
        const d = range(r, 0.1, 0.78);
        const x = s.x + Math.cos(a) * d;
        const z = s.z + Math.sin(a) * d;
        add(x, z, range(r, sizes[0], sizes[1]) * (0.75 + 0.4 * deep));
      }
    };
    ring(some(Q.ferns), addFern, [0.5, 0.95]);
    ring(some(Q.aroids), addAroid, [0.6, 1.0]);
    ring(some(Q.bushes), addBush, [0.5, 0.8]);
    ring(some(Q.stones), (x, z) => { place.addRock(x, z, range(r, 0.1, 0.24)); }, [1, 1]);
    for (let i = 0; i < Q.litter; i++) {
      const a = r() * 6.28;
      const d = range(r, 0, 0.5);
      addLitter(s.x + Math.cos(a) * d, s.z + Math.sin(a) * d, 5, 0.35);
    }
  }

  for (const p of O.middle.pitchers) {
    const [x, z] = point(p.at);
    place.stays("a pitcher plant", x, z, 0.75);
    place.settle("a pitcher plant", x, z, (n) => {
      const made = pitcherPlantShape({ tiles, seed: place.rseed(), leaves: 9, length: 0.62 * pools.less(n), pitchers: p.pitchers, size: [0.32, 0.5] });
      const stood = stand(made.geometry, { at: [x, height(x, z), z], turn: r() * 6.28 });
      stood.setAttribute("aGlow", new THREE.BufferAttribute(new Float32Array(stood.attributes.position!.count).fill(0.6), 1));
      made.geometry.dispose();
      return [["lantern", stood]];
    });
  }
  for (const [atRef, across] of O.middle.rocks) {
    const [x, z] = point(atRef);
    place.stays("a stone", x, z, across * 0.8);
    place.addRock(x, z, across, { layer: "major" });
  }

  {
    const Q = O.inner;
    const h = inner;
    for (let made = 0, tries = 0; made < Q.litter && tries < Q.litter * 40; tries++) {
      const [x, z] = place.somewhere(h);
      const spread = range(r, 0.25, 0.5);
      const bare = stoneAt(x, z);
      if (hexAt(x, z) !== h || !place.may(x, z, spread + 0.34) || away(FOREIGN, x, z) < 1.4 || r() > 1.1 - bare * smooth(0, creepMoss + 1, away(STONE, x, z)) * 1.15) continue;
      addLitter(x, z, 2 + Math.floor(r() * 4), spread);
      made++;
    }
    const atEdge = (x: number, z: number): boolean => {
      const bare = stoneAt(x, z);
      return bare > 0.12 && bare < 0.7;
    };
    for (let made = 0, tries = 0; made < Q.ferns && tries < 600; tries++) {
      const [x, z] = place.somewhere(h);
      const scale = range(r, 0.45, 0.7);
      if (hexAt(x, z) === h && place.may(x, z, 0.82 * scale) && atEdge(x, z) && away(STONE, x, z) < creepSoil + 0.6) { addFern(x, z, scale); made++; }
    }
    for (let made = 0, tries = 0; made < Q.stones && tries < 600; tries++) {
      const [x, z] = place.somewhere(h);
      const across = range(r, 0.08, 0.16);
      if (hexAt(x, z) === h && place.may(x, z, across) && stoneAt(x, z) < 0.5) { place.addRock(x, z, across); made++; }
    }
    for (const path of Q.creepers) {
      for (const [x, z] of path) {
        if (things.room(x, z) < 0.2) console.warn(`jungle: a creeper at ${x.toFixed(1)}, ${z.toFixed(1)} runs into a slot's clear disc`);
        if (hexAt(x, z) === inner && away(FOREIGN, x, z) < 1) console.warn(`jungle: a creeper at ${x.toFixed(1)}, ${z.toFixed(1)} reaches another sector's line`);
      }
      const fine: [number, number, number][] = [];
      for (let i = 0; i < path.length - 1; i++) {
        const p0 = path[i] as [number, number];
        const p1 = path[i + 1] as [number, number];
        for (let s = 0; s < 8; s++) {
          const t = s / 8;
          const x = lerp(p0[0], p1[0], t);
          const z = lerp(p0[1], p1[1], t);
          const w = 0.07 * N.fbm(x * 3 + i, z * 3, 2);
          fine.push([x + w, 0.012, z - w]);
        }
      }
      const made = creeperShape({ tiles, path: fine, width: 0.2 });
      const mid = fine[Math.floor(fine.length * 0.7)] as [number, number, number];
      made.deleteAttribute("aBend");
      made.deleteAttribute("color");
      things.add(mid[0], mid[2], "fallen", made, { reach: 0, shadow: false });
    }
  }
}
