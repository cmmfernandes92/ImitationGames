import * as THREE from "three";
import { airLight } from "../../../../../stage/kit/land/air-light.ts";
import { earthMaterial } from "../../../../../stage/kit/land/earth.ts";
import { makeLand, paintGeometry, type PaintOut, type PaintPoint } from "../../../../../stage/kit/land/recipes/land.ts";
import { hexLattice } from "../../../../../stage/kit/land/recipes/lattice.ts";
import { blend, lerp, makeNoise, smooth } from "../../../../../stage/kit/land/recipes/noise.ts";
import { makePeak } from "../../../../../stage/kit/land/recipes/peaks.ts";
import { sway } from "../../../../../stage/kit/land/sway.ts";
import { makeVapour } from "../../../../../stage/kit/land/vapour.ts";
import { merge, type Loose } from "../../../../../stage/kit/recipes/layout-util.ts";
import { cragShape } from "../../../../../stage/kit/nature/recipes/crag.ts";
import { rockShape } from "../../../../../stage/kit/nature/recipes/rock.ts";
import { tuftMaterial } from "../../../../../stage/kit/nature/tuft.ts";
import { tuftShape } from "../../../../../stage/kit/nature/recipes/tuft.ts";
import { range, rng } from "../../../../../stage/kit/rng.ts";
import { earthDetail } from "../../../../../stage/kit/textures.ts";
import { makePlots, stand } from "../../../board/recipes/plots.ts";
import { hexInset } from "../../../board/recipes/slots.ts";
import type { Biome, BiomeEnv } from "./types.ts";
import { MOUNTAINS, type MountainsBiomeOptions } from "./recipes/mountains-defaults.ts";

/** Single-hex mountains biome: faceted snow-capped massif, scree, crags, dead grass tufts, and spindrift cloud. */

const DESIGN = 7.5;

export { MOUNTAINS, type MountainsBiomeOptions };

/** Builds the single-hex mountains biome scaled to `size` metres. */
export function makeMountains({ size, seed, options }: BiomeEnv): Biome {
  const O = merge<MountainsBiomeOptions>(structuredClone(MOUNTAINS), options as Loose<MountainsBiomeOptions> | undefined);
  const S = DESIGN;
  const k = size / S;
  const C = O.colors;
  const r = rng(seed * 53 + 9);
  const N = makeNoise(seed);
  const group = new THREE.Group();
  group.name = "mountains";
  group.scale.setScalar(k);

  const peaks = O.peaks.map((p, i) => ({
    x: p.at[0],
    z: p.at[1],
    at: makePeak({ seed: seed + i * 7, height: p.height, radius: p.radius, faces: p.faces, skirt: O.scree }),
  }));
  const fold = { rise: 0, ridge: 0, hollow: 0, rock: 0 };
  const massif = (x: number, z: number): typeof fold => {
    const wx = x + 0.22 * N.fbm(x * 0.5 + 9, z * 0.5, 2);
    const wz = z + 0.22 * N.fbm(x * 0.5, z * 0.5 + 4, 2);
    let rise = 0;
    let next = 0;
    let ridge = 0;
    for (const p of peaks) {
      const s = p.at(wx - p.x, wz - p.z);
      if (s.rise > rise) { next = rise; rise = s.rise; ridge = s.ridge; }
      else if (s.rise > next) next = s.rise;
    }
    const rock = smooth(O.scree, O.scree + 0.9, rise);
    let m = rise * (1 + O.crease * rock * 0.5 * (N.ridged(wx * 0.55, wz * 0.55, 4, 0.5) - 0.45));
    const bed = m * 2.6;
    const step = Math.floor(bed);
    m = lerp(m, (step + smooth(0.25, 0.75, bed - step)) / 2.6, 0.38 * rock);
    fold.rise = m;
    fold.ridge = ridge;
    fold.rock = rock;
    fold.hollow = rock * Math.exp(-(rise - next) / 0.4);
    return fold;
  };
  const height = (x: number, z: number): number =>
    (massif(x, z).rise + 0.07 * N.fbm(x * 0.4, z * 0.4, 3) + 0.02 * N.fbm(x * 2.2, z * 2.2, 2)) * smooth(0, 0.8, hexInset(x, z, S));

  const paint = (out: PaintOut, { x, y, z, up, nx, nz, inset }: Readonly<PaintPoint>): void => {
    const settled = smooth(0, 1.2, inset);
    const n = N.fbm(x * 0.8, z * 0.8, 3) * settled;
    const fine = N.fbm(x * 3.1, z * 3.1 + 5, 2);
    const f = massif(x, z);
    const rocky = Math.max(smooth(0.93, 0.62, up), f.rock);
    blend(out.base, C.earth, C.rock, rocky);
    for (let i = 0; i < 3; i++) out.base[i] = (out.base[i] as number) * (1 + 0.3 * n + 0.2 * fine * rocky);
    const shade = 0.5 + 0.5 * (O.shade[0] * nx + O.shade[1] * nz);
    const lying = smooth(O.snowline - 0.5, O.snowline + 0.9, y + 1.7 * (shade - 0.5) + 1.3 * f.hollow - 0.9 * f.ridge + 0.9 * (up - 0.6) + 0.3 * fine);
    out.over[0] = C.snow[0];
    out.over[1] = C.snow[1];
    out.over[2] = C.snow[2];
    out.mix = lying * smooth(0.32, 0.66, up);
  };

  const gravel = earthDetail({ seed: seed + 1, grain: 1.25, pebbles: 0.4, pebbleCells: 56, cracks: 0.2, crackCells: 5 });
  const face = earthDetail({ seed: seed + 2, grain: 1.3, cracks: 0.5, crackCells: 13, strata: 0.9, bands: 11 });
  const ground = earthMaterial({ name: "mountains-ground", top: gravel, side: face, tile: [2.3, 2.6], relief: 0.032, breakup: -0.75, overRough: 0.62, overRelief: 0.2 });
  ground.flatShading = true;
  const surround = earthMaterial({ name: "mountains-surround", top: gravel, tile: [2.3, 2.3], relief: 0.016, color: new THREE.Color(...C.earth) });

  const lattice = hexLattice(S, O.cells);
  const land = makeLand({ lattice, heightAt: height, paint, material: ground, name: "mountains-land" });
  group.add(land.mesh);

  const plots = makePlots(S);
  const somewhere = (): [number, number] => {
    const a = r() * 6.28;
    const d = S * 0.95 * Math.sqrt(r());
    return [Math.cos(a) * d, Math.sin(a) * d];
  };
  const rockPaint = (out: PaintOut, at: Readonly<PaintPoint>): void => {
    paint(out, at);
    const n = N.fbm(at.x * 1.6 + at.y, at.z * 1.6 - at.y, 2);
    for (let i = 0; i < 3; i++) out.base[i] = (C.rock[i] as number) * (1 + 0.3 * n);
    out.mix = Math.max(out.mix, 0.55 * smooth(0.55, 0.95, at.up) * smooth(0.1, 0.5, N.fbm(at.x * 0.9 + 4, at.z * 0.9, 2)) * smooth(0.3, 0.9, at.y));
  };
  const addRock = (x: number, z: number, across: number): void => {
    const shape = rockShape({ seed: Math.floor(r() * 1e6), detail: across > 0.45 ? 3 : 2, cuts: 9 + Math.floor(r() * 6), keep: [0.45, 0.8], rough: 0.1 });
    const g = stand(shape, {
      at: [x, height(x, z) - across * 0.07, z],
      turn: r() * 6.28,
      lean: [range(r, -0.2, 0.2), range(r, -0.2, 0.2)],
      scale: [across * range(r, 0.8, 1.3), across * range(r, 0.6, 1.1), across * range(r, 0.8, 1.3)],
    });
    shape.dispose();
    plots.add(x, z, ground, paintGeometry(g, rockPaint));
  };
  for (const crag of O.crags) {
    const [x, z] = crag.at;
    const shape = cragShape({ seed: Math.floor(r() * 1e6), radius: crag.radius, height: crag.height, summits: 4, crease: 0.95, ragged: 0.34 });
    const g = stand(shape, { at: [x, height(x, z), z], turn: r() * 6.28 });
    shape.dispose();
    plots.add(x, z, ground, paintGeometry(g, rockPaint));
    for (let i = 0; i < crag.stones; i++) {
      const a = r() * 6.28;
      const d = crag.radius * range(r, 0.75, 1.5);
      addRock(x + Math.cos(a) * d, z + Math.sin(a) * d, crag.radius * range(r, 0.12, 0.42));
    }
  }
  for (let made = 0, tries = 0; made < O.stones && tries < O.stones * 12; tries++) {
    const [x, z] = somewhere();
    const m = massif(x, z).rise;
    if (hexInset(x, z, S) < 0.3 || m > 1.3 || r() > (m > 0.05 ? 1 : 0.22)) continue;
    addRock(x, z, range(r, 0.05, 0.2) * (r() < 0.1 ? 2.4 : 1) * (m > 0.05 ? 1.3 : 1));
    made++;
  }
  const clock = { value: 0 };
  const grass = sway(tuftMaterial("mountains-tuft"), clock, { reach: 0.05, pace: 2.2 });
  for (let made = 0, tries = 0; made < O.tufts && tries < O.tufts * 12; tries++) {
    const [x, z] = somewhere();
    if (hexInset(x, z, S) < 0.3 || massif(x, z).rise > 0.12) continue;
    const shape = tuftShape({ seed: Math.floor(r() * 1e6), blades: 30 + Math.floor(r() * 16), height: range(r, 0.2, 0.42), spread: range(r, 0.2, 0.38), width: 0.016, root: C.root, tip: C.straw });
    plots.add(x, z, grass, stand(shape, { at: [x, height(x, z) - 0.01, z], turn: r() * 6.28 }));
    shape.dispose();
    made++;
  }
  group.add(plots.build());

  const top = O.peaks[0] as (typeof O.peaks)[number];
  const shoulder = (p: (typeof O.peaks)[number], lift: number): [number, number, number] => [
    p.at[0] - p.radius * 0.4,
    height(p.at[0], p.at[1]) * lift,
    p.at[1] + p.radius * 0.2,
  ];
  const mist = makeVapour({
    seed: seed + 5,
    name: "mountains-mist",
    sources: [
      {
        at: [top.at[0], height(top.at[0], top.at[1]) + 0.05, top.at[1]] as const,
        spread: [0.2, 0.12, 0.2] as const,
        rise: [1.5, 0.3, 0.25] as const,
        loose: 0.35,
        life: 3.6,
        size: [0.25, 1.6] as const,
        opacity: 0.2,
        count: 60,
        bend: 0.3,
      },
      ...([[O.peaks[3] as (typeof O.peaks)[number], 0.8], [O.peaks[1] as (typeof O.peaks)[number], 0.6], [top, 0.5]] as const).map(([p, lift]) => ({
        at: shoulder(p, lift),
        spread: [0.8, 0.2, 0.6] as const,
        rise: [0.35, 0.04, 0.06] as const,
        loose: 0.5,
        life: 9,
        size: [0.6, 1.8] as const,
        opacity: 0.085,
        count: 34,
        bend: 1,
      })),
    ],
  });
  group.add(mist.mesh);

  const lit = new THREE.Color();
  return {
    name: "mountains",
    terrain: "rocks",
    group,
    heightAt: (x, z) => k * height(x / k, z / k),
    reach: 0,
    sunken: false,
    surround,
    setTaken: plots.setTaken,
    setTime(hour) {
      airLight(hour, lit);
      mist.set({ color: lit, base: lit, wind: O.wind });
    },
    update({ dt }) {
      clock.value += dt;
      mist.update(dt);
    },
    dispose() {
      land.dispose();
      plots.dispose();
      mist.dispose();
      for (const m of [ground, surround, grass]) m.dispose();
      for (const t of [gravel, face]) t.dispose();
    },
  };
}
