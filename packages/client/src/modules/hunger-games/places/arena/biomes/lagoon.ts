import * as THREE from "three";
import { airLight, nightOf } from "../../../../../stage/kit/land/air-light.ts";
import { earthMaterial } from "../../../../../stage/kit/land/earth.ts";
import { makeLand, paintGeometry, type PaintOut, type PaintPoint } from "../../../../../stage/kit/land/recipes/land.ts";
import { hexLattice } from "../../../../../stage/kit/land/recipes/lattice.ts";
import { blend, clamp01, lerp, makeNoise, smooth } from "../../../../../stage/kit/land/recipes/noise.ts";
import { makeVapour } from "../../../../../stage/kit/land/vapour.ts";
import { waterMaterial } from "../../../../../stage/kit/land/water.ts";
import { poolGeometry } from "../../../../../stage/kit/land/recipes/water.ts";
import { merge, type Loose } from "../../../../../stage/kit/recipes/layout-util.ts";
import { cragShape } from "../../../../../stage/kit/nature/recipes/crag.ts";
import { rockShape } from "../../../../../stage/kit/nature/recipes/rock.ts";
import { range, rng } from "../../../../../stage/kit/rng.ts";
import { earthDetail, rippleDetail } from "../../../../../stage/kit/textures.ts";
import { makePlots, stand } from "../../../board/recipes/plots.ts";
import { hexInset } from "../../../board/recipes/slots.ts";
import type { Biome, BiomeEnv } from "./types.ts";
import { LAGOON, type LagoonBiomeOptions } from "./recipes/lagoon-defaults.ts";

/** Single-hex sulphur lagoon biome: hot pool, ribbed steam vents, black crags, outflow stream, and night glow. */

const DESIGN = 7.5;

export { LAGOON, type LagoonBiomeOptions };

/** Builds the single-hex sulphur lagoon biome scaled to `size` metres. */
export function makeLagoon({ size, seed, options }: BiomeEnv): Biome {
  const O = merge<LagoonBiomeOptions>(structuredClone(LAGOON), options as Loose<LagoonBiomeOptions> | undefined);
  const S = DESIGN;
  const k = size / S;
  const C = O.colors;
  const W = O.level;
  const P = O.pool;
  const r = rng(seed * 31 + 7);
  const N = makeNoise(seed);
  const group = new THREE.Group();
  group.name = "lagoon";
  group.scale.setScalar(k);

  const shore = (x: number, z: number): number => {
    const dx = (x - P.at[0]) / P.stretch[0];
    const dz = (z - P.at[1]) / P.stretch[1];
    const d = Math.hypot(dx, dz) + 1e-6;
    return P.radius * (1 + P.wobble * N.fbm((dx / d) * 1.6 + 5, (dz / d) * 1.6 - 2, 3)) + 0.25 * N.fbm(x * 0.7, z * 0.7, 2) - d;
  };
  const path = O.outflow.path;
  const run = { inside: 0, dir: [0, 0] as [number, number] };
  const outflow = (x: number, z: number): typeof run => {
    let best = Infinity;
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i] as readonly [number, number];
      const b = path[i + 1] as readonly [number, number];
      const ex = b[0] - a[0];
      const ez = b[1] - a[1];
      const len2 = ex * ex + ez * ez;
      const t = clamp01(((x - a[0]) * ex + (z - a[1]) * ez) / len2);
      const d = Math.hypot(x - a[0] - ex * t, z - a[1] - ez * t);
      if (d < best) {
        best = d;
        const len = Math.sqrt(len2);
        run.dir[0] = ex / len;
        run.dir[1] = ez / len;
      }
    }
    run.inside = O.outflow.width / 2 - best;
    return run;
  };
  const vent = { rise: 0, near: 0 };
  const ventAt = (x: number, z: number): typeof vent => {
    vent.rise = 0;
    vent.near = 0;
    for (const v of O.vents) {
      const dx = x - v.at[0];
      const dz = z - v.at[1];
      const d = Math.hypot(dx, dz) * (1 + 0.28 * N.fbm(x * 0.9 + 31, z * 0.9, 2));
      if (d > v.radius * 1.3) continue;
      const up = Math.max(0, 1 - d / v.radius);
      const rill = 1 + 0.13 * Math.sin(Math.atan2(dz, dx) * 9 + 4 * N.noise(x * 0.8, z * 0.8)) * smooth(1, 0.45, up);
      let cone = v.height * Math.pow(up, 1.45) * rill * (1 + 0.3 * N.fbm(x * 1.9, z * 1.9 + 17, 3));
      const step = v.height / 9;
      if (cone < v.height * 0.55) cone = lerp(cone, Math.round(cone / step) * step, 0.5);
      cone -= v.height * 0.32 * Math.exp(-((d / (v.radius * 0.15)) ** 2));
      vent.rise = Math.max(vent.rise, cone);
      vent.near = Math.max(vent.near, clamp01(1 - d / (v.radius * 1.3)));
    }
    return vent;
  };

  const height = (x: number, z: number): number => {
    const s = shore(x, z);
    const stream = smooth(-0.45, 0.15, outflow(x, z).inside);
    let h = 0.05 * N.fbm(x * 0.3, z * 0.3, 3) + 0.018 * N.fbm(x * 1.7, z * 1.7, 2);
    h += 0.03 * Math.exp(-(((s + 0.3) / 0.45) ** 2));
    const bed = W - 0.03 - P.depth * Math.pow(smooth(0.1, 3.3, s), 1.7) * (0.82 + 0.3 * N.fbm(x * 0.6, z * 0.6, 2));
    h = lerp(h, bed, smooth(-0.45, 0.3, s));
    h = Math.min(h, lerp(h, W - 0.17, stream));
    const rise = ventAt(x, z).rise;
    if (rise > 0) h = Math.max(h, W - 0.22 + rise * 1.15);
    return h * Math.max(smooth(0, 0.7, hexInset(x, z, S)), h < 0 ? stream : 0);
  };

  const paint = (out: PaintOut, { x, y, z, inset }: Readonly<PaintPoint>): void => {
    const wet = Math.max(shore(x, z), outflow(x, z).inside);
    const nearEdge = Math.exp(-Math.abs(wet + 0.1) / 0.45);
    const settled = smooth(0, 1.2, inset);
    const n = N.fbm(x * 0.8, z * 0.8, 3) * settled;
    const fine = N.fbm(x * 2.6 + 7, z * 2.6, 3);
    const cone = ventAt(x, z).near;
    const under = smooth(0, 0.3, W - y);
    const sunk = smooth(0.12, 0.7, W - y);
    for (let i = 0; i < 3; i++) {
      out.base[i] = lerp((C.earth[i] as number) * (1 + 0.3 * n), lerp(C.shelf[i] as number, C.silt[i] as number, sunk), under);
    }
    const salt = smooth(0.12, 0.4, N.fbm(x * 0.6 + 3, z * 0.6 + 11, 3)) * 0.7 * (1 - nearEdge) * settled;
    const streak = smooth(0.15, 0.45, N.fbm(x * 0.3 + 40, z * 1.5, 3)) * Math.exp(-Math.max(0, -wet) / 2.4) * 0.75 * (1 - nearEdge) * settled;
    const patch = smooth(-0.3, 0.2, N.fbm(x * 0.9 - 4, z * 0.9 + 9, 3));
    const yellow = clamp01(Math.max(patch * (0.3 + 1.2 * nearEdge), smooth(0.04, 0.4, cone) * (1 - 0.8 * smooth(0.7, 0.95, cone)) * (0.55 + 0.6 * patch), streak * 1.5 - salt) - under * 0.6);
    blend(out.over, C.crust, C.sulphur, yellow);
    out.mix = clamp01(nearEdge * (0.62 + 0.9 * fine) + cone * 1.3 + Math.max(salt, streak)) * (1 - 0.5 * under) * (0.35 + 0.65 * settled);
  };

  const gravel = earthDetail({ seed: seed + 1, grain: 1.25, pebbles: 0.3, pebbleCells: 60, cracks: 0.6, crackCells: 6 });
  const face = earthDetail({ seed: seed + 2, cracks: 0.9, crackCells: 5, strata: 0.8, bands: 6 });
  const ground = earthMaterial({ name: "lagoon-ground", top: gravel, tile: [2.3, 2.3], relief: 0.014, breakup: 0.8, overRough: 0.8, overRelief: 0.8 });
  const stone = earthMaterial({ name: "lagoon-rock", top: face, tile: [1.6, 1.6], relief: 0.05, breakup: 0.6 });
  const surround = earthMaterial({ name: "lagoon-surround", top: gravel, tile: [2.3, 2.3], relief: 0.014, color: new THREE.Color(...C.earth) });

  const lattice = hexLattice(S, O.cells);
  const land = makeLand({ lattice, heightAt: height, paint, material: ground, name: "lagoon-land" });
  group.add(land.mesh);

  const ripple = rippleDetail({ seed: seed + 3 });
  const water = waterMaterial({ name: "lagoon-water", ripple, ...O.water });
  const drift = (x: number, z: number): [number, number] => {
    const o = outflow(x, z);
    const pull = smooth(-0.6, 0.1, o.inside) * 0.5;
    return [o.dir[0] * pull, o.dir[1] * pull];
  };
  const poolGeo = poolGeometry({ lattice, heights: land.heights, level: W, edge: 0.6, flow: drift });
  const pool = new THREE.Mesh(poolGeo, water);
  pool.name = "lagoon-pool";
  pool.renderOrder = 1;
  pool.receiveShadow = true;
  group.add(pool);

  const plots = makePlots(S);
  const rockPaint = (out: PaintOut, { x, y, z, up }: Readonly<PaintPoint>): void => {
    const n = N.fbm(x * 1.4 + y, z * 1.4 - y, 2);
    for (let i = 0; i < 3; i++) out.base[i] = (C.rock[i] as number) * (1 + 0.35 * n);
    blend(out.over, C.crust, C.sulphur, smooth(-0.1, 0.4, N.fbm(x * 0.9 + 2, z * 0.9, 2)));
    out.mix = smooth(0.32, 0, y - W) * (0.55 + 0.7 * n) + 0.16 * Math.max(0, up) * smooth(0.1, 0.5, n);
  };
  const addRock = (x: number, z: number, across: number, squat = 1): void => {
    const shape = rockShape({ seed: Math.floor(r() * 1e6), detail: across > 0.5 ? 3 : 2, cuts: 7 + Math.floor(r() * 5) });
    const g = stand(shape, {
      at: [x, height(x, z) - across * 0.08, z],
      turn: r() * 6.28,
      lean: [range(r, -0.15, 0.15), range(r, -0.15, 0.15)],
      scale: [across * range(r, 0.8, 1.25), across * squat * range(r, 0.75, 1.15), across * range(r, 0.8, 1.25)],
    });
    shape.dispose();
    plots.add(x, z, stone, paintGeometry(g, rockPaint));
  };
  for (const crag of O.crags) {
    const [x, z] = crag.at;
    const shape = cragShape({ seed: Math.floor(r() * 1e6), radius: crag.radius, height: crag.height, summits: 3, crease: 0.5 });
    const g = stand(shape, { at: [x, height(x, z), z], turn: r() * 6.28 });
    shape.dispose();
    plots.add(x, z, stone, paintGeometry(g, rockPaint));
    for (let i = 0; i < crag.stones; i++) {
      const a = r() * 6.28;
      const d = crag.radius * range(r, 0.8, 1.35);
      addRock(x + Math.cos(a) * d, z + Math.sin(a) * d, crag.radius * range(r, 0.14, 0.4), 0.9);
    }
  }
  for (let i = 0; i < O.stones; i++) {
    const a = r() * 6.28;
    const d = S * 0.95 * Math.sqrt(r());
    const x = Math.cos(a) * d;
    const z = Math.sin(a) * d;
    if (hexInset(x, z, S) > 0.25 && shore(x, z) < -0.25 && outflow(x, z).inside < -0.2 && ventAt(x, z).near === 0) {
      addRock(x, z, range(r, 0.04, 0.2));
    }
  }
  group.add(plots.build());

  const steam = makeVapour({
    seed: seed + 5,
    name: "lagoon-steam",
    sources: [
      ...O.vents.map((v) => ({
        at: [v.at[0], height(v.at[0], v.at[1]) + 0.1, v.at[1]] as const,
        spread: [0.07, 0.03, 0.07] as const,
        rise: [0, 0.6 + 1.5 * v.steam, 0] as const,
        loose: 0.3,
        life: 6,
        size: [0.16, 0.8 + 0.9 * v.steam] as const,
        opacity: 0.26 * v.steam,
        count: Math.round(150 * v.steam),
        bend: 1,
      })),
      {
        at: [P.at[0], W + 0.25, P.at[1]] as const,
        spread: [P.radius * 0.8, 0.1, P.radius * 0.6] as const,
        rise: [0, 0.12, 0] as const,
        loose: 0.5,
        life: 9,
        size: [1.2, 3.2] as const,
        opacity: 0.05,
        count: 40,
        bend: 0.5,
      },
    ],
  });
  group.add(steam.mesh);

  const lamp = new THREE.PointLight(C.glow, 0, 16, 1.6);
  lamp.position.set(P.at[0], 0.7, P.at[1]);
  group.add(lamp);

  const waterUniforms = water.userData.uniforms as Record<string, THREE.IUniform<number>>;
  const lit = new THREE.Color();
  const base = new THREE.Color();
  const glowing = new THREE.Color(C.glow);
  let clock = 0;
  return {
    name: "lagoon",
    terrain: "water",
    group,
    heightAt: (x, z) => k * Math.max(height(x / k, z / k), W),
    reach: 0,
    sunken: true,
    surround,
    setTaken: plots.setTaken,
    setTime(hour) {
      const night = nightOf(hour);
      const own = O.glow * Math.max(0, (hour.lamps - 0.8) / 0.7);
      (waterUniforms.uGlow as THREE.IUniform<number>).value = O.water.glow + own;
      lamp.intensity = 6 * own * night;
      airLight(hour, lit);
      steam.set({ color: lit, base: base.copy(lit).lerp(glowing, 0.55 * night), wind: O.wind });
    },
    update({ dt }) {
      clock += dt;
      (waterUniforms.uWaterTime as THREE.IUniform<number>).value = clock;
      steam.update(dt);
    },
    dispose() {
      land.dispose();
      plots.dispose();
      steam.dispose();
      poolGeo.dispose();
      for (const m of [ground, stone, surround, water]) m.dispose();
      for (const t of [gravel, face, ripple]) t.dispose();
    },
  };
}
