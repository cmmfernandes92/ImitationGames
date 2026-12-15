import * as THREE from "three";
import { airLight, nightOf } from "../../../../../../stage/kit/land/air-light.ts";
import { canopySheet, shadeMaterial } from "../../../../../../stage/kit/land/canopy.ts";
import { makeMotes } from "../../../../../../stage/kit/land/motes.ts";
import { clamp01, lerp, smooth } from "../../../../../../stage/kit/land/recipes/noise.ts";
import { makeShafts } from "../../../../../../stage/kit/land/shafts.ts";
import { makeVapour } from "../../../../../../stage/kit/land/vapour.ts";
import type { SectorHexGroups } from "../baked-meshes.ts";
import type { SectorHour } from "../types.ts";
import type { ForestBrook } from "./recipes/brook.ts";
import { DESIGN, ROOT3, type ForestHexSpots, type WoodConfig } from "./recipes/config.ts";
import type { ForestFrame } from "./recipes/layout.ts";
import type { ForestTerrain } from "./recipes/terrain.ts";

/** Overhead canopy shade sheet and per-hex sun shafts, fireflies, and waterfall mist. */

type Motes = ReturnType<typeof makeMotes>;
type Shafts = ReturnType<typeof makeShafts>;
type Vapour = ReturnType<typeof makeVapour>;

interface HexFx {
  shafts?: Shafts;
  fireflies?: Motes;
  mist?: Vapour;
}

export interface ForestAtmosphereContext {
  readonly options: WoodConfig;
  readonly seed: number;
  readonly group: THREE.Group;
  readonly parts: ReadonlyMap<string, SectorHexGroups>;
  readonly layout: ForestFrame;
  readonly brook: ForestBrook;
  readonly terrain: ForestTerrain;
  readonly shafts: readonly ForestHexSpots[];
  readonly fireflies: readonly ForestHexSpots[];
}

export interface ForestAtmosphere {
  setTime(hour: SectorHour, toSun: THREE.Vector3, onSky: (env: number) => void): void;
  update(dt: number, time: number): void;
  dispose(): void;
}

/** Builds the unseen overhead canopy shade sheet and per-hex air effects for the forest sector. */
export function buildForestAtmosphere(ctx: ForestAtmosphereContext): ForestAtmosphere {
  const { options: O, seed, group, parts, layout, brook, terrain, shafts, fireflies } = ctx;
  const S = DESIGN;
  const C = O.colors;
  const SH = O.shade;
  const { cos, sin, hexes, FOREIGN, RIM, OPEN, world, away, hexAt, depth } = layout;
  const { count, lip, pts, falls, surf } = brook;
  const { height } = terrain;

  const shadeMid: [number, number] = [0, -(S * ROOT3 * 2.75)];
  const GRID = 128;
  const coverGrid = new Float32Array((GRID + 1) * (GRID + 1));
  for (let j = 0; j <= GRID; j++) {
    for (let i = 0; i <= GRID; i++) {
      const x = shadeMid[0] + (i / GRID - 0.5) * SH.side;
      const z = shadeMid[1] + (j / GRID - 0.5) * SH.side;
      const h = hexAt(x, z);
      const clearOfOthers = smooth(0.6, 1.8, away(FOREIGN, x, z));
      coverGrid[j * (GRID + 1) + i] = !h
        ? 0
        : h.role === "landmark"
          ? lerp(0.12, SH.cover, smooth(0.5, 6, depth(x, z))) * clearOfOthers * smooth(0.3, 1.2, away(RIM, x, z))
          : h.role === "middle"
            ? 0.12 * smooth(4.5, 0, away(OPEN, x, z)) * clearOfOthers
            : 0;
    }
  }
  const coverAt = (u: number, v: number): number => {
    const fx = clamp01(u) * GRID;
    const fz = clamp01(v) * GRID;
    const i = Math.min(GRID - 1, Math.floor(fx));
    const j = Math.min(GRID - 1, Math.floor(fz));
    const tx = fx - i;
    const tz = fz - j;
    const w = GRID + 1;
    return lerp(
      lerp(coverGrid[j * w + i] as number, coverGrid[j * w + i + 1] as number, tx),
      lerp(coverGrid[(j + 1) * w + i] as number, coverGrid[(j + 1) * w + i + 1] as number, tx),
      tz,
    );
  };
  const gaps = canopySheet(seed + 6, { side: SH.side, patch: SH.patch, cover: coverAt });
  const shadeGeo = (() => {
    const n = 48;
    const position: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    for (let j = 0; j <= n; j++) {
      for (let i = 0; i <= n; i++) {
        const x = shadeMid[0] + (i / n - 0.5) * SH.side;
        const z = shadeMid[1] + (j / n - 0.5) * SH.side;
        position.push(x, Math.max(0, height(x, z)) + SH.lift, z);
        uv.push(i / n, j / n);
        if (i < n && j < n) {
          const a = j * (n + 1) + i;
          index.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(index);
    return g;
  })();
  const shadeMat = shadeMaterial(gaps, "forest-shade");
  const shade = new THREE.Mesh(shadeGeo, shadeMat);
  const hang = new THREE.Vector3();
  shade.name = "forest-shade";
  shade.userData.moves = true; // it sways (stage/kit/still.ts)
  shade.castShadow = true;
  shade.frustumCulled = false;
  shade.userData.noRays = true;
  group.add(shade);

  const shaftsByHex = new Map(shafts.map((s) => [s.hex, s.spots]));
  const firefliesByHex = new Map(fireflies.map((s) => [s.hex, s.spots]));
  const fx: HexFx[] = [];
  for (const h of hexes) {
    const layer = parts.get(h.key)!.fx;
    const own: HexFx = {};
    const shaftSpots = shaftsByHex.get(h.key);
    if (shaftSpots && shaftSpots.length) {
      own.shafts = makeShafts({
        spots: shaftSpots,
        length: 7, width: [0.8, 1.8], seed: seed + 9 + fx.length, name: `forest-shafts ${h.key}`,
      });
      layer.add(own.shafts.mesh);
    }
    const fireflySpots = firefliesByHex.get(h.key);
    if (fireflySpots && fireflySpots.length) {
      own.fireflies = makeMotes({
        spots: fireflySpots.map((p) => world(p[0], p[1], p[2])),
        wander: [0.7, 0.3, 0.7], size: 0.03, color: C.firefly, blink: 1, pace: 1, seed: seed + 7 + fx.length, name: `forest-fireflies ${h.key}`,
      });
      layer.add(own.fireflies.mesh);
    }
    const drops = falls.filter((f) => {
      const p = pts[f] as THREE.Vector3;
      return hexAt(p.x, p.z) === h;
    });
    if (drops.length) {
      own.mist = makeVapour({
        seed: seed + 5 + fx.length,
        name: `forest-mist ${h.key}`,
        sources: drops.map((f) => {
          const p = pts[f] as THREE.Vector3;
          return {
            at: world(p.x, (surf[Math.min(count, f + lip)] as number) + 0.08, p.z),
            spread: [0.15, 0.03, 0.15], rise: [0, 0.2, 0], loose: 0.5, life: 2.4, size: [0.12, 0.5], opacity: 0.07, count: 6, bend: 1,
          };
        }),
      });
      layer.add(own.mist.mesh);
    }
    fx.push(own);
  }

  const lit = new THREE.Color();
  const sunLocal = new THREE.Vector3();
  return {
    setTime(hour, toSun, onSky) {
      const night = nightOf(hour);
      sunLocal.set(toSun.x * cos + toSun.z * sin, toSun.y, -toSun.x * sin + toSun.z * cos);
      hang.set(sunLocal.x, 0, sunLocal.z).multiplyScalar(SH.lift / Math.max(sunLocal.y, 0.1));
      shade.position.copy(hang);
      lit.set(hour.sun.color);
      for (const own of fx) own.shafts?.set({ toSun, color: lit, strength: O.light * (1 - night) * smooth(0.05, 0.3, toSun.y) });
      onSky(hour.env);
      airLight(hour, lit);
      for (const own of fx) {
        own.mist?.set({ color: lit, base: lit, wind: O.wind });
        own.fireflies?.set({ glow: 2.6 * Math.sqrt(night) });
      }
    },
    update(dt, time) {
      for (const own of fx) {
        own.mist?.update(dt);
        own.fireflies?.update(dt);
        own.shafts?.update(dt);
      }
      shade.position.set(hang.x + Math.sin(time * 0.31) * 0.12, 0, hang.z + Math.cos(time * 0.23) * 0.1);
    },
    dispose() {
      shadeGeo.dispose();
      for (const own of fx) {
        own.shafts?.dispose();
        own.fireflies?.dispose();
        own.mist?.dispose();
      }
      shadeMat.dispose();
      gaps.dispose();
    },
  };
}
