import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { join } from "node:path";
import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import * as broadleaf from "../src/stage/kit/nature/recipes/broadleaf.ts";
import * as coniferRecipe from "../src/stage/kit/nature/recipes/conifer.ts";
import * as crag from "../src/stage/kit/nature/recipes/crag.ts";
import * as deciduous from "../src/stage/kit/nature/recipes/deciduous.ts";
import * as fernRecipe from "../src/stage/kit/nature/recipes/fern.ts";
import * as fish from "../src/stage/kit/nature/fish.ts";
import * as fissure from "../src/stage/kit/nature/fissure.ts";
import * as fissureRecipe from "../src/stage/kit/nature/recipes/fissure.ts";
import * as foliage from "../src/stage/kit/nature/recipes/foliage.ts";
import * as heather from "../src/stage/kit/nature/recipes/heather.ts";
import * as ivy from "../src/stage/kit/nature/ivy.ts";
import * as ivyRecipe from "../src/stage/kit/nature/recipes/ivy.ts";
import * as kapok from "../src/stage/kit/nature/recipes/kapok.ts";
import * as litter from "../src/stage/kit/nature/litter.ts";
import * as litterRecipe from "../src/stage/kit/nature/recipes/litter.ts";
import * as log from "../src/stage/kit/nature/recipes/log.ts";
import * as masonry from "../src/stage/kit/nature/recipes/masonry.ts";
import * as pineRecipe from "../src/stage/kit/nature/recipes/pine.ts";
import * as pitcher from "../src/stage/kit/nature/recipes/pitcher.ts";
import * as rafflesia from "../src/stage/kit/nature/recipes/rafflesia.ts";
import * as reed from "../src/stage/kit/nature/recipes/reed.ts";
import * as rock from "../src/stage/kit/nature/recipes/rock.ts";
import * as strip from "../src/stage/kit/nature/strip.ts";
import * as stripRecipe from "../src/stage/kit/nature/recipes/strip.ts";
import * as tuft from "../src/stage/kit/nature/tuft.ts";
import * as tuftRecipe from "../src/stage/kit/nature/recipes/tuft.ts";
import * as vent from "../src/stage/kit/nature/recipes/vent.ts";
import * as waterlily from "../src/stage/kit/nature/recipes/waterlily.ts";
import type { TileRect } from "../src/stage/kit/nature/recipes/foliage.ts";

/**
 * The nature kit (plants, trees, rocks, vents, fissures, logs, masonry, ivy, fish, water lilies), ported from the
 * 3D sandbox, must produce the exact same geometry, points, and material shaders bit for bit. Where the sandbox is
 * present (it is git-ignored), each part is run on both sides and compared; the golden hashes below were recorded
 * from the sandbox so parity stays checked when `references/` is absent.
 */

vi.mock("../../../references/wereolf/js/baked.js", () => ({ baked: (_name: string, make: unknown) => make }));
const SANDBOX = join(import.meta.dirname, "../../../references/wereolf/js/");
const hasSandbox = existsSync(SANDBOX);
const sandbox = async <T>(file: string): Promise<T> => (await import(/* @vite-ignore */ join(SANDBOX, file))) as T;

/** Exact bit-level digest of a sequence of IEEE-754 doubles (normalising -0 to 0 only if needed — here exact). */
function digest(values: Iterable<number>): string {
  const all = Float64Array.from(values);
  return createHash("sha256").update(new Uint8Array(all.buffer)).digest("hex").slice(0, 16);
}

/** Deterministic dummy tile rects matching the atlas key sets so shape tests need no DOM canvas. */
const JUNGLE_TILES = {
  ear: [0.001, 0.751, 0.249, 0.999],
  monstera: [0.251, 0.751, 0.499, 0.999],
  umbrella: [0.501, 0.751, 0.749, 0.999],
  spray: [0.751, 0.751, 0.999, 0.999],
  petal: [0.002, 0.502, 0.248, 0.748],
  litter: [0.251, 0.501, 0.499, 0.749],
  paddle: [0.501, 0.501, 0.624, 0.749],
  frond: [0.626, 0.501, 0.749, 0.749],
  skin: [0.752, 0.502, 0.873, 0.748],
  blade: [0.876, 0.501, 0.937, 0.749],
  vine: [0.938, 0.501, 0.999, 0.749],
  caladium: [0.001, 0.251, 0.249, 0.499],
  lid: [0.251, 0.376, 0.374, 0.499],
  plain: [0.377, 0.471, 0.405, 0.498],
  thicketA: [0.501, 0.001, 0.749, 0.499],
  thicketB: [0.751, 0.001, 0.999, 0.499],
} as const satisfies Record<string, TileRect>;

const POND_TILES = {
  pad: [0.001, 0.501, 0.249, 0.999],
  padOld: [0.251, 0.501, 0.499, 0.999],
  spray: [0.501, 0.501, 0.749, 0.999],
  litter: [0.751, 0.501, 0.999, 0.999],
  frond: [0.001, 0.001, 0.124, 0.499],
  strand: [0.126, 0.001, 0.187, 0.499],
  heather: [0.188, 0.001, 0.249, 0.499],
  heatherB: [0.251, 0.001, 0.312, 0.499],
  petal: [0.313, 0.251, 0.374, 0.499],
  heart: [0.313, 0.126, 0.374, 0.249],
  plain: [0.377, 0.19, 0.405, 0.248],
  twig: [0.501, 0.001, 0.749, 0.499],
} as const satisfies Record<string, TileRect>;

const IVY_TILES: readonly TileRect[] = [
  [0.002, 0.502, 0.498, 0.998],
  [0.502, 0.502, 0.998, 0.998],
  [0.002, 0.002, 0.498, 0.498],
  [0.502, 0.002, 0.998, 0.498],
];

/** Appends every attribute and index array of a BufferGeometry in sorted attribute order into `out`. */
function pushGeom(out: number[], g: THREE.BufferGeometry | null): void {
  if (!g) { out.push(-999); return; }
  for (const name of Object.keys(g.attributes).sort()) {
    const a = g.getAttribute(name);
    out.push(a.count, a.itemSize);
    for (let i = 0; i < a.array.length; i++) out.push(a.array[i] as number);
  }
  const idx = g.getIndex();
  out.push(idx ? idx.count : -1);
  if (idx) for (let i = 0; i < idx.array.length; i++) out.push(idx.array[i] as number);
  g.dispose();
}

// ---------- part samplers (run identically on client and sandbox) ----------

function stripTreeSamples(
  S: typeof stripRecipe, F: typeof fernRecipe, P: typeof pineRecipe, C: typeof coniferRecipe,
): number[] {
  const out: number[] = [];
  const s = S.emptyStrip();
  S.archStrip(s, { at: [0.2, 0.1, -0.3], turn: 1.2, length: 1.4, width: 0.35, pitch: [0.9, -0.4], segments: 5, fold: 0.12, ease: 1.2 });
  pushGeom(out, S.stripGeometry(s));
  pushGeom(out, F.fernShape({ seed: 3, fronds: 7, length: 0.9, width: 0.28, droop: 1.1 }));
  const pt = P.pineTrunk({ seed: 4, height: 11, girth: 0.38 });
  pushGeom(out, pt.trunk);
  out.push(...pt.centre(0), ...pt.centre(5.5), ...pt.centre(11));
  const p = P.pineShape({ seed: 2, height: 10, girth: 0.35, crown: 0.4, reach: 2.8 });
  pushGeom(out, p.trunk); pushGeom(out, p.boughs);
  const c = C.coniferShape({ seed: 5, height: 11, girth: 0.4, crown: 0.45, reach: 2.7, hang: 0.9, ragged: 0.6 });
  pushGeom(out, c.trunk); pushGeom(out, c.boughs);
  out.push(...c.centre(4), ...c.centre(9));
  return out;
}

function foliagePlantSamples(
  Fo: typeof foliage, B: typeof broadleaf, H: typeof heather, R: typeof reed, W: typeof waterlily, F: typeof fernRecipe,
): number[] {
  const out: number[] = [];
  const f = Fo.emptyFoliage();
  const tip = Fo.leafBlade(f, { at: [0.1, 0.2, -0.1], turn: 0.7, pitch: [0.8, -0.3], roll: 0.2, length: 0.9, width: 0.4, tile: JUNGLE_TILES.ear, cup: 0.15, wave: 0.02, segments: 4, columns: 2, tint: [[0.8, 0.9, 0.7], [1, 1, 0.9]], bend: [0.1, 0.9], back: 0.1 });
  const aPath = Fo.arc([0, 0, 0], { turn: 1.1, pitch: [1.3, 0.4], length: 1.2, steps: 4, ease: 1.1 });
  const hPath = Fo.hang([0, 2, 0], [3, 1.5, 1], { sag: 0.8, steps: 6, sway: [0.2, -0.1] });
  Fo.sweep(f, { path: aPath, radius: [0.04, 0.015], sides: 5, tile: JUNGLE_TILES.plain, tint: [0.2, 0.4, 0.1], bend: [0, 0.5] });
  Fo.sweep(f, { path: hPath, radius: (t) => 0.02 * (1 - 0.3 * t), sides: 4, tile: JUNGLE_TILES.plain, closed: false });
  out.push(...tip);
  pushGeom(out, Fo.foliageGeometry(f));
  pushGeom(out, Fo.retile(F.fernShape({ seed: 2, fronds: 4 }), JUNGLE_TILES.frond, [0.9, 1, 0.85], 0.7));
  const w = Fo.emptyWood();
  Fo.sweepWood(w, { path: aPath, radius: [0.1, 0.04], sides: 6, rough: (t, ang) => 0.1 * Math.sin(ang * 2 + t * 5) });
  pushGeom(out, Fo.woodGeometry(w));

  pushGeom(out, B.aroidShape({ tiles: JUNGLE_TILES, seed: 2, leaves: 5, kind: "ear" }));
  pushGeom(out, B.aroidShape({ tiles: JUNGLE_TILES, seed: 3, leaves: 4, kind: "caladium", fan: 2.2, face: 0.5 }));
  pushGeom(out, B.aroidShape({ tiles: JUNGLE_TILES, seed: 4, leaves: 4, kind: "monstera", hold: 0.8 }));
  pushGeom(out, B.paddleShape({ tiles: JUNGLE_TILES, seed: 2, leaves: 5 }));
  pushGeom(out, B.bromeliadShape({ tiles: JUNGLE_TILES, seed: 3, leaves: 12, spike: 0.45 }));
  pushGeom(out, B.bushShape({ tiles: JUNGLE_TILES, seed: 4, sprays: 5 }));
  pushGeom(out, B.strandShape({ tiles: JUNGLE_TILES, seed: 5, length: 1.8, cross: true }));
  pushGeom(out, B.strandShape({ tiles: JUNGLE_TILES, seed: 6, length: 1.2, cross: false }));
  pushGeom(out, B.creeperShape({ tiles: JUNGLE_TILES, path: [[0, 0, 0], [0.8, 0.05, 0.3], [1.7, 0.02, -0.2], [2.4, 0, 0.4]] }));

  pushGeom(out, H.heatherShape({ tiles: POND_TILES, seed: 3, sprigs: 12 }));
  pushGeom(out, R.cattailShape({ tiles: POND_TILES, seed: 2, blades: 10, heads: 2 }));
  pushGeom(out, R.rushShape({ tiles: POND_TILES, seed: 3, blades: 12, flowers: 0.4 }));
  pushGeom(out, W.lilyRaft({ tiles: POND_TILES, seed: 4, pads: 7, flowers: 2, buds: 1, allow: (x, z) => Math.hypot(x, z) < 1.1 }));
  return out;
}

function treeSamples(D: typeof deciduous, K: typeof kapok): number[] {
  const out: number[] = [];
  const openD = (x: number, y: number, z: number, what: deciduous.DeciduousClearanceKind): number =>
    what === "limb" && x > 4 ? 0 : y > 12 ? 0 : Math.hypot(x, z) < 5 ? 1 : 0.6;
  const dropD = (x: number, y: number, _z: number): number => Math.max(0, y - 0.5 - 0.1 * Math.abs(x));
  for (const [preset, seed] of [[D.ALDER, 2], [D.BIRCH, 3], [D.WILLOW, 4]] as const) {
    const t = D.deciduousShape({ tiles: POND_TILES, ...preset, seed, open: openD, drop: dropD, strands: preset === D.WILLOW ? 16 : 0 });
    pushGeom(out, t.trunk); pushGeom(out, t.crown);
    for (const h of t.holds) out.push(h[0], h[1], h[2]);
    out.push(t.top, t.reach);
  }
  const k = K.kapokShape({
    tiles: JUNGLE_TILES, seed: 3, height: 10, limbs: 4, strands: 5,
    open: (x, _y, z) => (Math.hypot(x, z) < 6 ? 1 : 0.5),
    allow: (a) => 2.2 + 0.5 * Math.cos(a),
  });
  pushGeom(out, k.trunk); pushGeom(out, k.crown);
  for (const h of k.holds) out.push(h[0], h[1], h[2]);
  for (const f of k.fins) out.push(f.a, f.far);
  out.push(...k.centre(5), k.top);
  const tf = K.treeFernShape({ tiles: JUNGLE_TILES, seed: 4, fronds: 9 });
  pushGeom(out, tf.trunk); pushGeom(out, tf.crown);
  const ut = K.umbrellaTreeShape({ tiles: JUNGLE_TILES, seed: 5, forks: 3, leaves: 6, open: (x, _y, z) => (x + z > -5 ? 1 : 0) });
  pushGeom(out, ut.trunk); pushGeom(out, ut.crown);
  for (const fk of ut.forks) out.push(fk[0], fk[1], fk[2]);
  const l = K.lianaShape({ from: [0, 6, 0], to: [4, 5.2, 2], sag: 1.3, seed: 7 });
  pushGeom(out, l.wood);
  for (const pt of l.path) out.push(pt[0], pt[1], pt[2]);
  out.push(...l.at(0), ...l.at(0.37), ...l.at(1));
  pushGeom(out, K.rootShape({ path: [[0, 0.2, 0], [0.9, 0.12, 0.4], [1.9, 0.04, 0.2], [2.8, -0.05, 0.7]], seed: 3 }));
  return out;
}

function jungleSpecialSamples(Pi: typeof pitcher, Ra: typeof rafflesia): number[] {
  const out: number[] = [];
  const p = Pi.pitcherShape({ tiles: JUNGLE_TILES, seed: 3, size: 1.1, face: 0.7 });
  pushGeom(out, p.geometry); out.push(...p.mouth, p.size);
  const pp = Pi.pitcherPlantShape({ tiles: JUNGLE_TILES, seed: 5, leaves: 7, pitchers: 2 });
  pushGeom(out, pp.geometry);
  for (const m of pp.mouths) out.push(m[0], m[1], m[2]);
  const rf = Ra.rafflesiaShape({ tiles: JUNGLE_TILES, seed: 2, radius: 1.4, lobes: 5 });
  pushGeom(out, rf.geometry); pushGeom(out, rf.glow); out.push(...rf.throat);
  return out;
}

function terrainPropSamples(
  Ro: typeof rock, Cr: typeof crag, Ve: typeof vent, Fi: typeof fissureRecipe, Lo: typeof log, Tu: typeof tuftRecipe, Li: typeof litterRecipe,
): number[] {
  const out: number[] = [];
  pushGeom(out, Ro.rockShape({ seed: 3, detail: 2, cuts: 8 }));
  pushGeom(out, Cr.cragShape({ seed: 4, radius: 1.3, height: 1.5, rings: 10, spokes: 20 }));
  const v = Ve.ventShape({ seed: 5, radius: 0.6, height: 0.5, rings: 10, spokes: 20, lean: [0.06, -0.04], swell: 0.3 });
  pushGeom(out, v.geometry); out.push(...v.mouth, v.top);
  const fis = Fi.fissureShape({ path: [[-1.5, -0.5], [0, 0.2], [1.8, -0.3]], heightAt: (x, z) => 0.1 * Math.sin(x) + 0.05 * z, seed: 7 });
  pushGeom(out, fis.geometry);
  for (const pt of fis.points) out.push(pt[0], pt[1], pt[2]);
  const l1 = Lo.logShape({ seed: 2, length: 5, girth: 0.42, stubs: 4, roots: 5, snapped: true });
  pushGeom(out, l1.wood); pushGeom(out, l1.clod);
  const l2 = Lo.logShape({ seed: 3, length: 4, girth: 0.35, stubs: 2, roots: 0, snapped: false });
  pushGeom(out, l2.wood); out.push(l2.clod === null ? 0 : 1);
  pushGeom(out, Lo.stumpShape({ seed: 6, girth: 0.45, height: 0.9 }));
  pushGeom(out, Tu.tuftShape({ seed: 4, blades: 10 }));
  pushGeom(out, Li.litterShape({ seed: 5, count: 9 }));
  return out;
}

function masonryIvySamples(M: typeof masonry, Iv: typeof ivyRecipe): number[] {
  const out: number[] = [];
  const line = M.ruinLine([[0, 2.4], [2.5, 3.1], [5, 1.4]], { ragged: 0.35, bites: 0.4, seed: 3 });
  for (let s = 0; s <= 5; s += 0.5) out.push(line(s));
  const wall = M.stood(M.wallBlocks({
    length: 5, thick: 0.65, height: line, foot: (s) => -0.1 + 0.05 * s,
    openings: [{ s: [1.6, 2.7], y: [0.8, 2.0], lintel: 0.4, sill: true }],
    strings: [1.2], seed: 2, bonded: [true, false],
  }), { at: [1, 0, -2], turn: 0.4 });
  const arch = M.stood(M.archBlocks({ span: 2.6, pier: 0.9, spring: 2.5, height: (s) => 4.2 - 0.15 * Math.abs(s), seed: 4 }), { at: [-3, 0, 1], turn: -0.3 });
  const pillar = M.stood(M.pillarBlocks({ side: 0.75, height: 2.2, lean: 0.08, seed: 5 }), { at: [3, 0, 2], turn: 0.8 });
  const flight = M.stood(M.flightBlocks({ width: 2.4, steps: 4, seed: 6 }), { at: [0, 0, 3], turn: 1.1 });
  const tumbled = M.tumbledBlock({ at: [2.2, 0.1, -0.5], seed: 7 });
  const flags = M.flagBlocks({
    at: [-1, -1], turn: 0.25, length: 3, width: 2.4, seed: 8,
    height: (x, z) => 0.02 * Math.sin(x) + 0.01 * z,
    keep: (x, z) => (Math.hypot(x, z) < 3 ? 0.9 : 0.4),
    level: (x, _z) => x < 0,
  });
  const all = [...wall, ...arch, ...pillar, ...flight, tumbled, ...flags];
  for (const pt of M.blockPoints(tumbled)) out.push(pt[0], pt[1], pt[2]);
  const geom = M.masonryGeometry(all, (o, a) => {
    const k = 0.45 + 0.08 * a.tone + 0.05 * a.edge;
    o.base[0] = k; o.base[1] = k * 0.95; o.base[2] = k * 0.9;
    o.over = [0.15, 0.24, 0.08];
    o.mix = a.up * 0.6 + (a.loose ? 0.2 : 0);
  }, { seed: 9 });
  pushGeom(out, geom);
  const climbed = Iv.ivyOn(all, { at: [1.5, -1.8], reach: 2.5, climb: 2.8, tiles: IVY_TILES, seed: 3 });
  const trailed = Iv.ivyAlong({ path: [[0, 0, 0], [1.2, 0.1, 0.6], [2.4, 0.05, 0.2]], tiles: IVY_TILES, seed: 4 });
  pushGeom(out, climbed); pushGeom(out, trailed);
  return out;
}

function shoalSamples(Fi: typeof fish): number[] {
  const shoal = Fi.makeShoal({
    seed: 5,
    fish: [
      { at: [0.5, -0.25, -0.3], radius: [1.2, 0.8] },
      { at: [-1.1, -0.35, 0.9], radius: [0.7, 1.4], pace: -0.18, size: 0.28, tint: [1, 0.8, 0.5] },
      { at: [0, -0.2, 1.5], radius: [0.9, 0.9] },
    ],
  });
  const g = shoal.mesh.geometry;
  const uTime0 = (shoal.mesh.material.uniforms.uTime as { value: number }).value;
  shoal.set({ light: new THREE.Color(0.8, 0.9, 1.0) });
  shoal.update(1.25);
  const uTime1 = (shoal.mesh.material.uniforms.uTime as { value: number }).value;
  const uLight = (shoal.mesh.material.uniforms.uLight as { value: THREE.Color }).value.toArray();
  const nums: number[] = [];
  pushGeom(nums, g);
  nums.push(uTime0, uTime1, ...uLight);
  shoal.dispose();
  return nums;
}

type MaterialKit = {
  strip: typeof strip;
  tuft: typeof tuft;
  fissure: typeof fissure;
  litter: typeof litter;
  ivy: typeof ivy;
  fish: typeof fish;
};

/** Material properties and shader sources for all nature kit materials. */
function materialText(K: MaterialKit): string[] {
  const map = new THREE.Texture();
  const val = (v: unknown): string => (v instanceof THREE.Texture ? "texture" : typeof v === "object" && v !== null && "toArray" in v ? JSON.stringify((v as { toArray(): number[] }).toArray()) : JSON.stringify(v ?? null));
  const settings = (m: THREE.Material): string => {
    const o = m as unknown as Record<string, unknown>;
    const keys = ["name", "type", "roughness", "metalness", "transparent", "depthWrite", "vertexColors", "side", "alphaTest", "alphaToCoverage", "polygonOffset", "polygonOffsetFactor", "polygonOffsetUnits"];
    return [...keys.map((k) => `${k}=${val(o[k])}`), `map=${val(o.map)}`].join(" ");
  };
  const shoal = K.fish.makeShoal({ fish: [{ at: [0, -0.2, 0], radius: [1, 1] }], seed: 2 });
  const sm = shoal.mesh.material;
  const out = [
    settings(K.strip.leafMaterial("leaf", map)),
    settings(K.strip.leafMaterial("bough", map, { rough: 0.65, cut: 0.38 })),
    settings(K.tuft.tuftMaterial("grass")),
    settings(K.fissure.fissureMaterial("crack")),
    settings(K.litter.litterMaterial(map, "needles")),
    settings(K.ivy.ivyMaterial(map, "wall-ivy")),
    settings(sm),
    ...Object.keys(sm.uniforms).sort().map((k) => `${k}=${val(sm.uniforms[k]?.value)}`),
    sm.vertexShader,
    sm.fragmentShader,
  ];
  shoal.dispose();
  return out;
}

const clientParts = {
  stripTrees: () => stripTreeSamples(stripRecipe, fernRecipe, pineRecipe, coniferRecipe),
  foliagePlants: () => foliagePlantSamples(foliage, broadleaf, heather, reed, waterlily, fernRecipe),
  trees: () => treeSamples(deciduous, kapok),
  jungleSpecials: () => jungleSpecialSamples(pitcher, rafflesia),
  terrainProps: () => terrainPropSamples(rock, crag, vent, fissureRecipe, log, tuftRecipe, litterRecipe),
  masonryIvy: () => masonryIvySamples(masonry, ivyRecipe),
  shoal: () => shoalSamples(fish),
};

const clientMaterialKit = (): MaterialKit => ({ strip, tuft, fissure, litter, ivy, fish });

/** Recorded from the sandbox on the same seeds and inputs. */
const GOLDEN = {
  stripTrees: "e26eb8ccb270de24",
  foliagePlants: "803e6f738a7637f9",
  trees: "6ff2f039fe44826e",
  jungleSpecials: "8e95d65e0b5f6de6",
  terrainProps: "22709a54de1b256e",
  masonryIvy: "8af2bc6a8e6d4a59",
  shoal: "ffbd880042a3dda7",
};
const GOLDEN_MATERIALS = "4961d03b8679174d";

describe("the nature kit, against the sandbox it was ported from", () => {
  describe.skipIf(!hasSandbox)("run side by side", () => {
    it("strip, fern, pine and conifer shapes match bit for bit", async () => {
      expect(clientParts.stripTrees()).toEqual(stripTreeSamples(
        await sandbox("hex/props/strip.js"), await sandbox("hex/props/fern.js"), await sandbox("hex/props/pine.js"), await sandbox("hex/props/conifer.js"),
      ));
    });
    it("foliage helpers, broadleaf, heather, reed and waterlily match bit for bit", async () => {
      expect(clientParts.foliagePlants()).toEqual(foliagePlantSamples(
        await sandbox("hex/props/foliage.js"), await sandbox("hex/props/broadleaf.js"), await sandbox("hex/props/heather.js"),
        await sandbox("hex/props/reed.js"), await sandbox("hex/props/waterlily.js"), await sandbox("hex/props/fern.js"),
      ));
    });
    it("deciduous (alder, birch, willow) and kapok, tree fern, umbrella tree, liana, root match bit for bit", async () => {
      expect(clientParts.trees()).toEqual(treeSamples(await sandbox("hex/props/deciduous.js"), await sandbox("hex/props/kapok.js")));
    });
    it("pitcher and rafflesia match bit for bit", async () => {
      expect(clientParts.jungleSpecials()).toEqual(jungleSpecialSamples(await sandbox("hex/props/pitcher.js"), await sandbox("hex/props/rafflesia.js")));
    });
    it("rock, crag, vent, fissure, log, stump, tuft and litter match bit for bit", async () => {
      expect(clientParts.terrainProps()).toEqual(terrainPropSamples(
        await sandbox("hex/props/rock.js"), await sandbox("hex/props/crag.js"), await sandbox("hex/props/vent.js"),
        await sandbox("hex/props/fissure.js"), await sandbox("hex/props/log.js"), await sandbox("hex/props/tuft.js"), await sandbox("hex/props/litter.js"),
      ));
    });
    it("masonry builders, geometry and ivy placement match bit for bit", async () => {
      expect(clientParts.masonryIvy()).toEqual(masonryIvySamples(await sandbox("hex/props/masonry.js"), await sandbox("hex/props/ivy.js")));
    });
    it("fish shoal instanced attributes and animation match bit for bit", async () => {
      expect(clientParts.shoal()).toEqual(shoalSamples(await sandbox("hex/props/fish.js")));
    });
    it("materials and shoal shaders match the sandbox", async () => {
      const kit: MaterialKit = {
        strip: await sandbox("hex/props/strip.js"), tuft: await sandbox("hex/props/tuft.js"), fissure: await sandbox("hex/props/fissure.js"),
        litter: await sandbox("hex/props/litter.js"), ivy: await sandbox("hex/props/ivy.js"), fish: await sandbox("hex/props/fish.js"),
      };
      expect(materialText(clientMaterialKit())).toEqual(materialText(kit));
    });
  });

  it.each(Object.keys(GOLDEN) as (keyof typeof GOLDEN)[])("%s matches the sandbox's golden hash", (part) => {
    expect(digest(clientParts[part]())).toBe(GOLDEN[part]);
  });

  it("materials match the sandbox's golden hash", () => {
    expect(createHash("sha256").update(materialText(clientMaterialKit()).join("\n")).digest("hex").slice(0, 16)).toBe(GOLDEN_MATERIALS);
  });

  it("replaces LEAF_A2C address switch with an alphaToCoverage option defaulting to true", () => {
    const map = new THREE.Texture();
    expect(strip.leafMaterial("a", map).alphaToCoverage).toBe(true);
    expect(strip.leafMaterial("b", map, { alphaToCoverage: false }).alphaToCoverage).toBe(false);
    expect(litter.litterMaterial(map).alphaToCoverage).toBe(true);
    expect(litter.litterMaterial(map, "l", { alphaToCoverage: false }).alphaToCoverage).toBe(false);
    expect(ivy.ivyMaterial(map).alphaToCoverage).toBe(true);
    expect(ivy.ivyMaterial(map, "i", { alphaToCoverage: false }).alphaToCoverage).toBe(false);
  });
});
