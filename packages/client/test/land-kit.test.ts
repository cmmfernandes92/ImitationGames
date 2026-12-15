import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { join } from "node:path";
import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { airLight, nightOf, type HourLight } from "../src/stage/kit/land/air-light.ts";
import { canopySheet, canopyTexture } from "../src/stage/kit/land/canopy.ts";
import { earthMaterial } from "../src/stage/kit/land/earth.ts";
import { makeLand, type Lattice, type Painter } from "../src/stage/kit/land/recipes/land.ts";
import { makeMotes } from "../src/stage/kit/land/motes.ts";
import { makeNoise } from "../src/stage/kit/land/recipes/noise.ts";
import { makeArete, makePeak } from "../src/stage/kit/land/recipes/peaks.ts";
import { makeShafts } from "../src/stage/kit/land/shafts.ts";
import { makeSky, sunDirection } from "../src/stage/kit/land/sky.ts";
import { bakeSurround, stillWaterMaterial } from "../src/stage/kit/land/still-water.ts";
import { sway } from "../src/stage/kit/land/sway.ts";
import { through } from "../src/stage/kit/land/through.ts";
import { underlit } from "../src/stage/kit/land/underlight.ts";
import { bakeUnderlight } from "../src/stage/kit/land/recipes/underlight.ts";
import { makeVapour, type VapourSource } from "../src/stage/kit/land/vapour.ts";
import { makeVent } from "../src/stage/kit/land/recipes/vents.ts";
import { waterMaterial } from "../src/stage/kit/land/water.ts";
import { poolGeometry } from "../src/stage/kit/land/recipes/water.ts";
import { Profile, Shell } from "../src/stage/kit/plates.ts";
import { earthDetail, rippleDetail } from "../src/stage/kit/recipes/land-detail.ts";
import { tileNoise } from "../src/stage/kit/recipes/tile-noise.ts";
import { rng } from "../src/stage/kit/rng.ts";

/**
 * The land kit, ported from the 3D sandbox, must compute exactly what the sandbox computes: the same seed gives the
 * same numbers, bit for bit. Where the sandbox is here (it is git-ignored), each part is run on both sides and
 * compared; the golden hashes below were taken from the sandbox, so the port stays checked once it is gone.
 */

// the sandbox's baked() keeps painted results as files in a browser: here it only paints
vi.mock("../../../references/wereolf/js/baked.js", () => ({ baked: (_name: string, make: unknown) => make }));
const SANDBOX = join(import.meta.dirname, "../../../references/wereolf/js/");
const hasSandbox = existsSync(SANDBOX);
/** A sandbox module, typed as the client module it was ported to. */
const sandbox = async <T>(file: string): Promise<T> => (await import(/* @vite-ignore */ join(SANDBOX, file))) as T;

/** A hash of numbers, exact to the bit. */
function digest(values: Iterable<number> | ArrayLike<number>): string {
  const all = Float64Array.from(values as ArrayLike<number>);
  return createHash("sha256").update(new Uint8Array(all.buffer)).digest("hex").slice(0, 16);
}

const POINTS: [number, number][] = [];
for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) POINTS.push([(i - 4) * 3.37 + 0.11 * j, (j - 4) * 2.93 - 0.07 * i]);

function noiseSamples(N: typeof import("../src/stage/kit/land/recipes/noise.ts")): number[] {
  const out: number[] = [];
  for (const seed of [1, 7, 12345]) {
    const n = N.makeNoise(seed);
    for (const [x, z] of POINTS) out.push(n.noise(x, z), n.fbm(x, z), n.fbm(x * 0.3, z * 0.3, 6, 0.6), n.ridged(x, z), n.ridged(x, z, 3, 0.7));
  }
  return out;
}

function tileSamples(T: typeof import("../src/stage/kit/recipes/tile-noise.ts")): number[] {
  const out: number[] = [];
  for (const seed of [1, 41]) {
    const t = T.tileNoise(seed, 64);
    const o = t.octave(5), f = t.fbm([3, 6, 12], 0.6), c = t.cells(7);
    for (const [x, z] of POINTS) out.push(o(x + 20, z + 20), f(x * 3, z * 3), ...c(x + 30, z + 30));
    out.push(t.r());
  }
  return out;
}

function peakSamples(P: typeof import("../src/stage/kit/land/recipes/peaks.ts")): number[] {
  const out: number[] = [];
  const shapes = [
    P.makePeak({ seed: 3, height: 40, radius: 30, faces: 7, skirt: 2 }),
    P.makePeak({ seed: 9, height: 12, radius: 8 }),
    P.makePeak({ height: 20, planes: [[0, 1.2], [100, 0.8], [210, 1.5], [300, 1]], skirt: 1 }),
    P.makeArete({ from: [-10, 2, 18], to: [12, -3, 11], flanks: [1.3, 1.8], ends: [2.2, 1.6], skirt: 0.5 }),
  ];
  for (const at of shapes) for (const [x, z] of POINTS) { const r = at(x * 2, z * 2); out.push(r.rise, r.ridge); }
  return out;
}

function ventSamples(V: typeof import("../src/stage/kit/land/recipes/vents.ts")): number[] {
  const out: number[] = [];
  const vents = [V.makeVent({ seed: 4, height: 3, radius: 5 }), V.makeVent({ seed: 11, height: 2.2, radius: 3, lean: [0.4, -0.2], swell: 0.6, ribs: 7 })];
  for (const at of vents) for (const [x, z] of POINTS) { const r = at(x * 0.5, z * 0.5); out.push(r.rise, r.mouth, r.near); }
  return out;
}

function plateGeometry(K: typeof import("../src/stage/kit/plates.ts"), R: typeof import("../src/stage/kit/rng.ts")) {
  const P = new K.Profile(0.4, 0);
  const a = P.to(0.5, 0.05);
  const b = P.curve((t) => [0.5 + 0.1 * Math.sin(t * Math.PI), 0.05 + 0.4 * t], 8);
  const c = P.to(0.3, 0.6);
  const d = P.to(0, 0.62);
  const S = new K.Shell(P, R.rng(5), { steps: 36 });
  S.ring(a, b, 5, { phase: 0.3 });
  S.plate(b, c, 0.2, 2.1, { low: false, uv: "planar" });
  S.plate(c, d, 0, Math.PI * 2, { high: false, tone: 0.8 });
  S.core(0, d);
  const g = S.geometry();
  return [g.plates.getAttribute("position"), g.plates.getAttribute("normal"), g.plates.getAttribute("uv"), g.plates.getAttribute("color"), g.core.getAttribute("position"), g.core.getAttribute("normal")].map((x) => Array.from(x.array));
}

/** A small triangular lattice, like the one a cell of land is built on. */
function lattice(n: number, step: number): Lattice {
  const x: number[] = [], z: number[] = [], inset: number[] = [], tris: number[] = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    x.push((i - n / 2 + (j % 2) * 0.3) * step); z.push((j - n / 2) * step * 0.866);
    inset.push(Math.min(i, n - i, j, n - j) * step);
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1; tris.push(a, c, b, b, c, d); }
  return { count: x.length, x: Float32Array.from(x), z: Float32Array.from(z), inset: Float32Array.from(inset), triangles: Uint32Array.from(tris) };
}
const heightAt = (x: number, z: number): number => Math.sin(x * 0.7) * 0.8 + Math.cos(z * 0.5) * 0.6 - 0.3;
const paint: Painter = (out, at) => {
  out.base[0] = 0.2 + 0.1 * at.up; out.base[1] = 0.15 + at.nx * 0.05; out.base[2] = 0.1 + at.y * 0.02;
  out.over = [0.8, 0.82, 0.85];
  out.mix = at.up * 1.4 - 0.5 + Math.min(at.inset, 3) * 0.1;
};

function landNumbers(
  L: typeof import("../src/stage/kit/land/recipes/land.ts"), W: typeof import("../src/stage/kit/land/recipes/water.ts"),
  U: typeof import("../src/stage/kit/land/recipes/underlight.ts"), S: typeof import("../src/stage/kit/land/still-water.ts"),
): number[][] {
  const lat = lattice(14, 0.5);
  const land = L.makeLand({ lattice: lat, heightAt, paint, material: new THREE.MeshBasicMaterial() });
  const g = land.mesh.geometry;
  U.bakeUnderlight(g, [{ x: 0.5, y: 0.2, z: -0.4, power: 2 }, { x: -2, y: 1, z: 1, power: 0.7 }], { reach: 4, dark: (i) => i % 7 === 0 });
  const pool = W.poolGeometry({ lattice: lat, heights: land.heights, level: 0.1, edge: 0.6, flow: (x, z) => [z * 0.1, -x * 0.05] });
  const map = S.bakeSurround({ box: [-4, -3, 4, 3], size: 40, top: 5 });
  map.stamp(0.5, 0.2, 1.2, 3, [0.2, 0.4, 0.1]);
  map.stamp(-2, 1, 0.1, 1.5, [0.5, 0.3, 0.2]);
  map.land(heightAt, (x, z, out) => { out[0] = 0.3 + x * 0.01; out[1] = 0.25; out[2] = 0.2 + z * 0.01; }, -0.2);
  const surround = map.commit();
  return [
    Array.from(land.heights),
    ...["position", "normal", "color", "aOver", "aMix", "aGlow"].map((k) => Array.from(g.getAttribute(k).array)),
    ...["position", "normal", "aDepth", "aFlow", "aFroth"].map((k) => Array.from(pool.getAttribute(k).array)),
    Array.from(pool.getIndex()?.array ?? []),
    Array.from(surround.image.data as Uint8Array),
  ];
}

const SOURCES: VapourSource[] = [
  { at: [0, 0.2, 0], spread: [0.3, 0.1, 0.3], rise: [0, 0.6, 0.1], loose: 0.4, life: 6, size: [0.4, 2.2], opacity: 0.5, count: 12, bend: 0.7 },
  { at: [2, 0, -1], rise: [0.1, 0.3, 0], life: 9, size: [1, 3], opacity: 0.3, count: 5 },
];
const SPOTS: [number, number, number][] = [[0, 0, 0], [1, 0.2, -2], [-3, 0.5, 1.5], [2.5, 0, 2]];
const HOURS: HourLight[] = [
  { sun: { color: "#ffe6c4", intensity: 3.2 }, hemi: { sky: "#b9cdf2", intensity: 0.5 }, sky: {} },
  { sun: { color: "#9fb4ff", intensity: 0.6 }, hemi: { sky: "#26355c", intensity: 0.3 }, sky: { stars: 0.8 } },
];

function airNumbers(
  V: typeof import("../src/stage/kit/land/vapour.ts"), Sh: typeof import("../src/stage/kit/land/shafts.ts"), M: typeof import("../src/stage/kit/land/motes.ts"),
  A: typeof import("../src/stage/kit/land/air-light.ts"), Sk: typeof import("../src/stage/kit/land/sky.ts"),
): number[][] {
  const vapour = V.makeVapour({ sources: SOURCES, seed: 5 });
  const vg = vapour.mesh.geometry;
  const shafts = Sh.makeShafts({ spots: SPOTS, seed: 3, width: [0.4, 1.1] });
  const motes = M.makeMotes({ spots: SPOTS, seed: 8 });
  const puff = vapour.uniforms.uMap.value.image.data as Uint8Array;
  return [
    ...["aStart", "aVel", "aLife", "aLook"].map((k) => Array.from(vg.getAttribute(k).array)),
    [vapour.uniforms.uTime.value],
    Array.from(puff),
    ...["aFoot", "aShape"].map((k) => Array.from(shafts.mesh.geometry.getAttribute(k).array)),
    ...["aHome", "aPhase"].map((k) => Array.from(motes.mesh.geometry.getAttribute(k).array)),
    HOURS.flatMap((h) => [...A.airLight(h).toArray(), A.nightOf(h)]),
    [...Sk.sunDirection(135, 30).toArray(), ...Sk.sunDirection(-20, 4).toArray()],
  ];
}

function detailBytes(D: typeof import("../src/stage/kit/recipes/land-detail.ts"), C: typeof import("../src/stage/kit/land/canopy.ts")): number[][] {
  const data = (t: THREE.DataTexture): number[] => Array.from(t.image.data as Uint8Array);
  return [
    data(D.earthDetail({ size: 64, seed: 3 })),
    data(D.earthDetail({ size: 64, seed: 9, grain: 0.7, pebbles: 0.8, pebbleCells: 9, cracks: 0.6, crackCells: 4, squeeze: 2, strata: 0.9, bands: 5 })),
    data(D.rippleDetail({ size: 32 })),
    data(C.canopyTexture(6, { cover: 0.6, patch: 3, radius: 12 }, 48)),
    data(C.canopySheet(7, { side: 30, patch: 4, cover: (u, v) => Math.max(0, 1 - Math.hypot(u - 0.5, v - 0.5) * 2.2) }, 48)),
  ];
}


type Kit = {
  earth: typeof import("../src/stage/kit/land/earth.ts"); water: typeof import("../src/stage/kit/land/water.ts"); still: typeof import("../src/stage/kit/land/still-water.ts");
  sway: typeof import("../src/stage/kit/land/sway.ts"); through: typeof import("../src/stage/kit/land/through.ts"); under: typeof import("../src/stage/kit/land/underlight.ts");
  sky: typeof import("../src/stage/kit/land/sky.ts"); vapour: typeof import("../src/stage/kit/land/vapour.ts"); shafts: typeof import("../src/stage/kit/land/shafts.ts"); motes: typeof import("../src/stage/kit/land/motes.ts");
};

/** Every material's settings, uniforms and shaders, as three would compile them (its onBeforeCompile run on three's own sources). */
function shaderText(K: Kit): string[] {
  const grain = new THREE.Texture(), ripple = new THREE.Texture(), map = new THREE.Texture();
  const value = (v: unknown): string => (v instanceof THREE.Texture ? "texture" : typeof v === "object" && v !== null && "toArray" in v ? JSON.stringify((v as { toArray(): number[] }).toArray()) : JSON.stringify(v ?? null));
  const settings = (m: THREE.Material): string => {
    const o = m as unknown as Record<string, unknown>;
    const keys = ["name", "type", "roughness", "metalness", "transparent", "depthWrite", "envMapIntensity", "specularIntensity", "ior", "premultipliedAlpha", "vertexColors", "side", "blending", "fog", "colorWrite", "alphaTest"];
    return [...keys.map((k) => `${k}=${value(o[k])}`), `color=${value(o.color)}`, `defines=${JSON.stringify(m.defines ?? null)}`].join(" ");
  };
  const compiled = (m: THREE.Material): string[] => {
    const lib = THREE.ShaderLib.physical;
    const shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader } as THREE.WebGLProgramParametersWithUniforms;
    m.onBeforeCompile(shader, undefined as never);
    const uniforms = Object.entries(shader.uniforms).sort(([a], [b]) => a.localeCompare(b)).map(([k, u]) => `${k}=${value(u.value)}`);
    return [settings(m), ...uniforms, shader.vertexShader, shader.fragmentShader];
  };
  const raw = (m: THREE.ShaderMaterial): string[] => [settings(m), ...Object.keys(m.uniforms).sort().map((k) => `${k}=${value(m.uniforms[k]?.value)}`), m.vertexShader, m.fragmentShader];
  const clock = { value: 2.5 };
  const light = { value: new THREE.Color(0.9, 0.4, 0.1) };
  const sky = K.sky.makeSky({ radius: 300 });
  sky.set({ zenith: "#3a5a9a", horizon: "#c8d4e0", ground: "#4a4038", gain: 1.3, sunDir: new THREE.Vector3(0.3, 0.5, -0.8), sunColor: "#fff0d8", glow: 0.8, stars: 0.2 });
  sky.picture(map, { turn: 0.7, gain: 2, sun: 0.4, tint: "#ffe8d0", low: 0.3 });
  return [
    ...compiled(K.earth.earthMaterial({ top: grain, tile: [3, 4], relief: 0.05, breakup: -0.4, overRelief: 0.3 })),
    ...compiled(K.earth.earthMaterial({ name: "rock", top: grain, side: ripple, color: "#808070" })),
    ...compiled(K.water.waterMaterial({ ripple, shallow: "#4ab0a0", fall: 2, glow: 0.3, mirror: 0.8, glint: 0.6 })),
    ...compiled(K.still.stillWaterMaterial({ ripple })),
    ...compiled(K.still.stillWaterMaterial({ ripple, ruffle: [0.4, 0.7, 0.3], surround: { map, box: [-5, -4, 6, 7], turn: 0.4, scale: 1.3, top: 12, reach: 20, steps: 10, far: [30, 60], sheen: 0.5 } })),
    ...compiled(K.through.through(K.sway.sway(new THREE.MeshStandardMaterial({ name: "leaf", side: THREE.DoubleSide }), clock, { reach: 0.06, pace: 0.9 }), { amount: 0.5, tint: "#b0d060", deep: 0.4 })),
    ...compiled(K.through.through(new THREE.MeshStandardMaterial({ name: "frond" }))),
    ...compiled(K.under.underlit(K.earth.earthMaterial({ top: grain }), light)),
    [K.still.stillWaterMaterial({ ripple, surround: { map, box: [0, 0, 1, 1], turn: 0, scale: 1, top: 16, steps: 9.6 } }).customProgramCacheKey()],
    ...raw(sky.mesh.material as THREE.ShaderMaterial),
    ...raw(K.vapour.makeVapour({ sources: SOURCES }).mesh.material),
    ...raw(K.shafts.makeShafts({ spots: SPOTS }).mesh.material),
    ...raw(K.motes.makeMotes({ spots: SPOTS, color: "#ffd080" }).mesh.material),
  ].flat();
}
const clientKit = (): Kit => ({
  earth: { earthMaterial }, water: { waterMaterial }, still: { stillWaterMaterial, bakeSurround }, sway: { sway }, through: { through },
  under: { underlit }, sky: { makeSky, sunDirection }, vapour: { makeVapour }, shafts: { makeShafts }, motes: { makeMotes },
});

const client = {
  noise: () => noiseSamples({ makeNoise } as typeof import("../src/stage/kit/land/recipes/noise.ts")),
  tile: () => tileSamples({ tileNoise }),
  peaks: () => peakSamples({ makePeak, makeArete }),
  vents: () => ventSamples({ makeVent }),
  plates: () => plateGeometry({ Profile, Shell }, { rng } as typeof import("../src/stage/kit/rng.ts")),
  land: () => landNumbers({ makeLand } as typeof import("../src/stage/kit/land/recipes/land.ts"), { poolGeometry } as typeof import("../src/stage/kit/land/recipes/water.ts"), { bakeUnderlight } as typeof import("../src/stage/kit/land/recipes/underlight.ts"), { bakeSurround } as typeof import("../src/stage/kit/land/still-water.ts")),
  air: () => airNumbers({ makeVapour }, { makeShafts }, { makeMotes }, { airLight, nightOf }, { sunDirection } as typeof import("../src/stage/kit/land/sky.ts")),
  detail: () => detailBytes({ earthDetail, rippleDetail }, { canopyTexture, canopySheet } as typeof import("../src/stage/kit/land/canopy.ts")),
};


/** What the sandbox gave for each part (sha-256 of the numbers as doubles, first 16 hex digits). */
const GOLDEN = {
  noise: "641cc232f531a282",
  tile: "d235054de5fbcc77",
  peaks: "3f2f6ca20812b068",
  vents: "fefe48b322d6e9f2",
  plates: "eea667883e108205",
  land: "eb803e62bdb29e1c",
  air: "7da70bf15f54a9b0",
  detail: "e3ad08c60236fcbc",
};
const whole = (parts: number[] | number[][]): string => digest((parts as (number | number[])[]).flat());

describe("the land kit, against the sandbox it was ported from", () => {
  describe.skipIf(!hasSandbox)("run side by side", () => {
    it("noise: the same seed gives the same values", async () => {
      expect(client.noise()).toEqual(noiseSamples(await sandbox("hex/noise.js")));
    });
    it("tile noise: octaves, fbm, cells and the stream after them", async () => {
      expect(client.tile()).toEqual(tileSamples(await sandbox("textures.js")));
    });
    it("peaks and arêtes", async () => {
      expect(client.peaks()).toEqual(peakSamples(await sandbox("hex/peaks.js")));
    });
    it("vents", async () => {
      expect(client.vents()).toEqual(ventSamples(await sandbox("hex/vents.js")));
    });
    it("plates: the same shell, vertex for vertex", async () => {
      expect(client.plates()).toEqual(plateGeometry(await sandbox("plates.js"), await sandbox("rng.js")));
    });
    it("land, pool, underlight and the surround map", async () => {
      expect(client.land()).toEqual(landNumbers(await sandbox("hex/land.js"), await sandbox("hex/water.js"), await sandbox("hex/underlight.js"), await sandbox("hex/stillwater.js")));
    });
    it("vapour (and its puff), shafts, motes, the air's light and the sun's way", async () => {
      expect(client.air()).toEqual(airNumbers(await sandbox("hex/vapour.js"), await sandbox("hex/shafts.js"), await sandbox("hex/motes.js"), await sandbox("hex/biomes/air.js"), await sandbox("hex/sky.js")));
    });
    it("earth and ripple detail, and the canopy's leaves", async () => {
      expect(client.detail()).toEqual(detailBytes(await sandbox("hex/detail.js"), await sandbox("hex/canopy.js")));
    });
    it("materials: settings, uniforms and shaders as compiled", async () => {
      const kit: Kit = {
        earth: await sandbox("hex/earth.js"), water: await sandbox("hex/water.js"), still: await sandbox("hex/stillwater.js"), sway: await sandbox("hex/sway.js"), through: await sandbox("hex/through.js"),
        under: await sandbox("hex/underlight.js"), sky: await sandbox("hex/sky.js"), vapour: await sandbox("hex/vapour.js"), shafts: await sandbox("hex/shafts.js"), motes: await sandbox("hex/motes.js"),
      };
      const mine = shaderText(clientKit()), theirs = shaderText(kit);
      expect(mine.length).toBe(theirs.length);
      mine.forEach((text, i) => expect(text, `part ${i}`).toBe(theirs[i]));
    });
  });

  it.each(Object.keys(GOLDEN) as (keyof typeof GOLDEN)[])("%s matches the sandbox's numbers", (part) => {
    expect(whole(client[part]())).toBe(GOLDEN[part]);
  });

  it("materials match the sandbox's shaders", () => {
    expect(createHash("sha256").update(shaderText(clientKit()).join("\n")).digest("hex").slice(0, 16)).toBe("c95d608eb0a583a4");
  });

  it("plates and land have the sandbox's shape", () => {
    const [plates, , , , core] = client.plates();
    expect([(plates?.length ?? 0) / 3, (core?.length ?? 0) / 3]).toEqual([3348, 2376]);
    const [heights, , , , , , pool] = client.land();
    expect([heights?.length, (pool?.length ?? 0) / 3]).toEqual([225, 75]);
  });

  it("noise stays in its ranges", () => {
    const n = makeNoise(3);
    for (const [x, z] of POINTS) {
      expect(Math.abs(n.fbm(x, z))).toBeLessThanOrEqual(1);
      expect(n.ridged(x, z)).toBeGreaterThanOrEqual(0);
      expect(n.ridged(x, z)).toBeLessThanOrEqual(1);
    }
  });
});
