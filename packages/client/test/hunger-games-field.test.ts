import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { LOOKS } from "../src/cast/looks.ts";
import type { CastSeat } from "../src/stage/place.ts";
import { hexLattice } from "../src/stage/kit/land/recipes/lattice.ts";
import { FLOOR_DEFAULTS } from "../src/stage/kit/surfaces/polished-floor.ts";
import { earthDetail } from "../src/stage/kit/textures.ts";
import * as geometry from "../src/modules/hunger-games/board/geometry.ts";
import * as plots from "../src/modules/hunger-games/board/recipes/plots.ts";
import * as sectorFrameMod from "../src/modules/hunger-games/board/recipes/sector-frame.ts";
import * as sectorPlotsMod from "../src/modules/hunger-games/board/sector-plots.ts";
import * as biomeIndex from "../src/modules/hunger-games/places/arena/biomes/index.ts";
import * as biomeLayout from "../src/modules/hunger-games/places/arena/biomes/layout.ts";
import * as apronMod from "../src/modules/hunger-games/places/arena/field/apron.ts";
import * as capitolStoneMod from "../src/modules/hunger-games/places/arena/field/capitol-stone.ts";
import * as closureMod from "../src/modules/hunger-games/places/arena/field/closure.ts";
import * as fieldMod from "../src/modules/hunger-games/places/arena/field/field.ts";
import * as fieldLayoutMod from "../src/modules/hunger-games/places/arena/field/layout.ts";
import { HUNGER_GAMES_DOME_FIELD, HUNGER_GAMES_FIELD, SKY_URLS } from "../src/modules/hunger-games/places/arena/field/layouts.ts";
import * as muttationsMod from "../src/modules/hunger-games/places/arena/field/muttations.ts";
import * as podsMod from "../src/modules/hunger-games/places/arena/field/pods.ts";
import * as screenMod from "../src/modules/hunger-games/places/arena/field/screen.ts";
import * as swarmsMod from "../src/modules/hunger-games/places/arena/field/swarms.ts";
import * as sectorsMod from "../src/modules/hunger-games/places/arena/sectors/index.ts";
import type { SectorEnv, SectorHour } from "../src/modules/hunger-games/places/arena/sectors/types.ts";

/**
 * Hunger Games full-size arena field, sectors, biomes, board geometry, plots, lattice, layouts, and closure hex-night
 * mapping — compared bit for bit against the sandbox modules they were ported from, with golden hashes so parity stays
 * checked when `references/` is absent. The one deliberate difference: the client has no specks in the air (`SPECKS`).
 */

vi.mock("../../../references/wereolf/js/baked.js", () => ({ baked: (_name: string, make: unknown) => make }));
const REFS_ROOT = join(import.meta.dirname, "../../../references/wereolf/");
const SANDBOX = join(REFS_ROOT, "js/");
const hasSandbox = existsSync(SANDBOX);
const sandbox = async <T>(file: string): Promise<T> => (await import(/* @vite-ignore */ join(SANDBOX, file))) as T;

// Minimal headless canvas stub so builders that paint seeded atlases/detail textures run cleanly in Node.
class StubCanvas {
  width = 0;
  height = 0;
  private ctx: CanvasRenderingContext2D | null = null;
  getContext(): CanvasRenderingContext2D {
    if (this.ctx) return this.ctx;
    const noop = (): void => {};
    const gradient = { addColorStop: noop };
    const own: Record<string, unknown> = {
      createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
      getImageData: (_x: number, _y: number, w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
      createRadialGradient: () => gradient,
      createLinearGradient: () => gradient,
      putImageData: noop,
    };
    this.ctx = new Proxy({}, {
      get: (_, k: string) => own[k] ?? noop,
      set: (_, k: string, v: unknown) => { own[k] = v; return true; },
    }) as unknown as CanvasRenderingContext2D;
    return this.ctx;
  }
}
const fakeDocument = { createElement: (tag: string) => (tag === "canvas" ? new StubCanvas() : null) };
const scope = globalThis as unknown as { document?: typeof fakeDocument };
beforeAll(() => { scope.document = fakeDocument; });
afterAll(() => { delete scope.document; });

// ---------- hashing helpers ----------

function digestNumbers(values: Iterable<number>): string {
  const all = Float64Array.from(values);
  return createHash("sha256").update(new Uint8Array(all.buffer)).digest("hex").slice(0, 16);
}

function digestStrings(parts: readonly string[]): string {
  return createHash("sha256").update(parts.join("\n")).digest("hex").slice(0, 16);
}

interface GeomSummary {
  readonly name: string;
  readonly type: string;
  readonly visible: boolean;
  readonly transform: string;
  readonly vertices: number;
  readonly indices: number;
  readonly bounds: readonly number[] | null;
  readonly hash: string;
}

function summarizeGeometry(g: THREE.BufferGeometry | null): Omit<GeomSummary, "name" | "type" | "visible" | "transform"> {
  if (!g) return { vertices: -1, indices: -1, bounds: null, hash: "null" };
  const h = createHash("sha256");
  const pos = g.getAttribute("position");
  const vertices = pos ? pos.count : 0;
  for (const name of Object.keys(g.attributes).sort()) {
    const a = g.getAttribute(name);
    h.update(`${name}:${a.count}:${a.itemSize}:`);
    const arr = a.array as ArrayBufferView;
    h.update(new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength));
  }
  const idx = g.getIndex();
  const indices = idx ? idx.count : -1;
  h.update(`index:${indices}:`);
  if (idx) {
    const arr = idx.array as ArrayBufferView;
    h.update(new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength));
  }
  let bounds: number[] | null = null;
  if (pos && pos.count > 0) {
    g.computeBoundingBox();
    const b = g.boundingBox;
    if (b) bounds = [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z];
  }
  return { vertices, indices, bounds, hash: h.digest("hex").slice(0, 16) };
}

function summarizeObject(root: THREE.Object3D): GeomSummary[] {
  root.updateMatrixWorld(true);
  const out: GeomSummary[] = [];
  root.traverse((o) => {
    const isGeom = o instanceof THREE.Mesh || o instanceof THREE.Line || o instanceof THREE.Points;
    if (!isGeom) return;
    const xf = digestNumbers([...o.position.toArray(), ...o.quaternion.toArray(), ...o.scale.toArray()]);
    const base = summarizeGeometry(o.geometry);
    let hash = base.hash;
    if (o instanceof THREE.InstancedMesh) {
      const ih = createHash("sha256");
      ih.update(base.hash);
      ih.update(`inst:${o.count}:`);
      const arr = o.instanceMatrix.array;
      ih.update(new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength));
      hash = ih.digest("hex").slice(0, 16);
    }
    out.push({
      name: o.name,
      type: o.type,
      visible: o.visible,
      transform: xf,
      vertices: base.vertices,
      indices: base.indices,
      bounds: base.bounds,
      hash,
    });
  });
  return out;
}

const SAMPLE_HOUR: SectorHour & { readonly hemi: { readonly sky: THREE.ColorRepresentation; readonly ground: THREE.ColorRepresentation; readonly intensity: number } } = {
  sun: { color: "#fff1d8", intensity: 2.6, elevation: 42, azimuth: 135 },
  hemi: { sky: "#b8d0ee", ground: "#6a5c46", intensity: 0.9 },
  sky: { stars: 0 },
  env: 0.72,
  lamps: 0,
  glint: 1,
};

const NIGHT_HOUR: SectorHour & { readonly hemi: { readonly sky: THREE.ColorRepresentation; readonly ground: THREE.ColorRepresentation; readonly intensity: number } } = {
  sun: { color: "#b6c8e8", intensity: 0.35, elevation: 25, azimuth: 210 },
  hemi: { sky: "#203050", ground: "#10141c", intensity: 0.3 },
  sky: { stars: 1 },
  env: 0.32,
  lamps: 1,
  glint: 0.4,
};

const TO_SUN = new THREE.Vector3(0.5, 0.7, 0.5).normalize();
const ROLE_ORDER = ["cornucopia", "inner", "middle", "landmark"] as const;

// ---------- samplers ----------

function latticeSamples(makeLattice: typeof hexLattice): number[] {
  const out: number[] = [];
  for (const [size, n] of [[7.5, 4], [7.5, 16], [12, 24]] as const) {
    const l = makeLattice(size, n);
    out.push(l.n, l.step, l.count, l.triangles.length);
    for (let i = 0; i < l.count; i++) out.push(l.x[i]!, l.z[i]!, l.inset[i]!);
    for (let i = 0; i < l.triangles.length; i++) out.push(l.triangles[i]!);
  }
  return out;
}

function boardPlotsSamples(
  G: typeof geometry,
  SF: typeof sectorFrameMod,
  Pl: typeof plots,
  SP: typeof sectorPlotsMod,
): number[] {
  const out: number[] = [];
  const all = G.boardHexes(7.5);
  out.push(all.length);
  for (const h of all) {
    out.push(h.q, h.r, h.ring, h.sector ? G.SECTORS.indexOf(h.sector) : -1, h.centre[0], h.centre[1], ROLE_ORDER.indexOf(h.role));
  }
  for (const s of G.SECTORS) {
    const sh = G.sectorHexes(all, s);
    out.push(G.SECTOR_AXIS[s], sh.length);
    for (const h of sh) out.push(G.bearing(h.key), h.centre[0], h.centre[1]);
  }
  out.push(G.CLEAR);

  const nHexes = G.sectorHexes(all, "N");
  const frame = SF.sectorFrame({ axis: G.SECTOR_AXIS.N, size: 7.5, hexes: nHexes });
  for (const ref of ["A.C", "W.C", "E.C", "MW.C", "M.C", "I.C", "A.T1", "W.S3", "E.U2", "A.X1", "A.Y1", "MW.S4", "I.T2"] as const) {
    out.push(...frame.point(ref));
  }
  for (const [x, z] of [[0, -26], [-8, -22], [9, -20], [-5, -14], [0, -13], [0, 0]] as const) {
    const h = frame.hexAt(x, z);
    out.push(
      h ? frame.hexes.indexOf(h) : -1,
      frame.away(frame.edges.RIM, x, z),
      frame.away(frame.edges.FOREIGN, x, z),
      frame.away(frame.edges.OPEN, x, z),
    );
  }
  out.push(frame.spots.length, frame.pods.length, ...frame.arenaSlots([0, 1, 2, 3, 4, 5, 6]));

  const mat = new THREE.MeshStandardMaterial();
  const box = new THREE.BoxGeometry(0.4, 0.6, 0.4);
  const p = Pl.makePlots(7.5);
  for (const [x, z] of [[0, 0], [3.5, 0], [-3.5, 0], [0, 3.5], [2, -2], [9, 9]] as const) {
    const g = Pl.stand(box.clone(), { at: [x, 0.3, z], turn: x * 0.2, lean: [0.05, -0.04], scale: [1, 1.2, 0.9] });
    out.push(p.add(x, z, mat, g) ? 1 : 0);
  }
  p.build();
  p.setTaken([1, 4]);
  for (const s of summarizeObject(p.group)) out.push(s.visible ? 1 : 0, s.vertices, s.indices, ...(s.bounds ?? []));
  p.dispose();

  const sp = SP.makeSectorPlots({ hexes: nHexes, size: 7.5, clear: G.CLEAR });
  for (const h of nHexes) {
    const [cx, cz] = h.centre;
    out.push(sp.add(cx, cz, mat, Pl.stand(box.clone(), { at: [cx, 0.2, cz] }), { layer: "major" }) ? 1 : 0);
    out.push(sp.add(cx + 3.2, cz - 1.1, mat, Pl.stand(box.clone(), { at: [cx + 3.2, 0.1, cz - 1.1] }), { layer: "minor" }) ? 1 : 0);
  }
  const built = sp.build();
  sp.setTaken(nHexes[0]!.key, [0, 2]);
  for (const h of nHexes) {
    const entry = built.get(h.key)!;
    for (const s of [...summarizeObject(entry.major), ...summarizeObject(entry.minor)]) {
      out.push(s.visible ? 1 : 0, s.vertices, s.indices, ...(s.bounds ?? []));
    }
  }
  sp.dispose();
  box.dispose();
  mat.dispose();
  return out;
}

function layoutSamples(
  BL: typeof biomeLayout,
  FL: typeof fieldLayoutMod,
  rawOpen: unknown,
  rawDome: unknown,
): string[] {
  const hex = BL.resolveHex({
    name: "test-hex",
    seed: 11,
    biome: { kind: "forest" },
    cornucopia: false,
    orbs: [
      { id: "o1", character: "jade", slot: 0 },
      { id: "o2", character: "basalt", slot: 3, look: 0 },
    ],
  } as never);
  const badHex = BL.resolveHex({
    name: "bad-hex",
    cornucopia: false,
    orbs: [
      { id: "a", character: "jade", slot: 1 },
      { id: "b", character: "basalt", slot: 2 },
    ],
    size: 2,
  } as never);

  const stripPictures = (obj: unknown): unknown => {
    const clone = structuredClone(obj) as Record<string, unknown>;
    const times = clone.times as Record<string, Record<string, unknown>> | undefined;
    if (times) for (const t of Object.values(times)) delete t.picture;
    return clone;
  };
  const openResolved = FL.resolveBoard(stripPictures(rawOpen) as never);
  const domeResolved = FL.resolveBoard(stripPictures(rawDome) as never);

  return [
    JSON.stringify(hex),
    JSON.stringify(BL.checkHex(hex)),
    JSON.stringify(BL.checkHex(badHex)),
    JSON.stringify(openResolved),
    JSON.stringify(domeResolved),
  ];
}

function closureSamples(Cl: typeof closureMod): number[] {
  const out: number[] = [];
  for (let ring = 0; ring <= 4; ring++) {
    for (let closed = 0; closed <= 4; closed++) {
      out.push(Cl.ringFogAge(ring, closed));
    }
  }
  const cases = [
    { N: 0, NE: 0, SE: 0, S: 0, SW: 0, NW: 0 },
    { N: 1, NE: 2, SE: 3, S: 4, SW: 0, NW: 1 },
    { N: 3, S: 2 },
  ];
  for (const c of cases) {
    const map = Cl.sectorHexNights(c);
    for (const [k, v] of [...map.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      const { q, r } = geometry.parse(k);
      out.push(q, r, v);
    }
  }

  const c = Cl.makeClosure({ size: 7.5, radius: 55, seed: 7, heightAt: (x, z) => 0.1 * Math.sin(x * 0.1) + 0.05 * Math.cos(z * 0.1) });
  c.set({ N: 1, SE: 2, S: 3 });
  for (const [x, z] of [[0, 0], [0, -13], [0, -26], [19, -11], [0, 26], [-22, -13]] as const) {
    out.push(c.fogTop(x, z));
  }
  c.spread({ N: 2, NE: 2, SE: 3, S: 3 }); // includes NE 0→2 multi-ring jump!
  c.update(0.5);
  c.update(2.0);
  c.update(3.5);
  c.light({ toSun: TO_SUN, sun: new THREE.Color("#fff1d8"), ambient: new THREE.Color("#b8d0ee") });
  for (const [x, z] of [[0, 0], [0, -13], [0, -26], [19, -11], [0, 26], [-22, -13]] as const) {
    out.push(c.fogTop(x, z));
  }
  for (const s of geometry.SECTORS) out.push(c.nights[s]);
  c.night();
  c.update(5.0);
  for (const s of geometry.SECTORS) out.push(c.nights[s]);
  c.set({});
  out.push(c.any ? 1 : 0);
  c.dispose();
  return out;
}

function fieldSubmoduleSamples(
  Ap: typeof apronMod,
  CS: typeof capitolStoneMod,
  Sc: typeof screenMod,
  Po: typeof podsMod,
  Mu: typeof muttationsMod,
  Sw: typeof swarmsMod,
  G: typeof geometry,
): { summaries: GeomSummary[]; nums: number[]; shaders: string[] } {
  const summaries: GeomSummary[] = [];
  const nums: number[] = [];
  const shaders: string[] = [];

  const loop: [number, number][] = Array.from({ length: 12 }, (_, i) => {
    const a = (i * Math.PI) / 6;
    return [Math.cos(a) * 32, Math.sin(a) * 32];
  });
  const apron = Ap.makeApron({ loop, radius: 55, stone: { size: 64 } });
  summaries.push(...summarizeObject(apron.group));
  apron.dispose();

  const detail = earthDetail({ seed: 19, size: 64 });
  const stone = CS.makeCapitolStone({
    size: 7.5,
    cells: 16,
    paving: { ...FLOOR_DEFAULTS, stone: { ...FLOOR_DEFAULTS.stone, size: 64 } },
    stone: (x, z) => Math.max(0, Math.min(1, 0.5 + 0.05 * x - 0.03 * z)),
    creep: (x) => Math.max(0, Math.min(1, 0.4 - 0.03 * x)),
    paint: (o, { x, z }) => {
      o.base[0] = 0.25 + 0.01 * x;
      o.base[1] = 0.32;
      o.base[2] = 0.18 + 0.01 * z;
      o.over = [0.2, 0.3, 0.15];
      o.mix = Math.max(0, Math.min(1, 0.5 + 0.05 * x - 0.03 * z));
    },
    ground: { top: detail },
  });
  summaries.push(...summarizeObject(stone.mesh));
  const lib = THREE.ShaderLib.physical;
  const sh = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader } as THREE.WebGLProgramParametersWithUniforms;
  (stone.mesh.material as THREE.Material).onBeforeCompile(sh, undefined as never);
  shaders.push(sh.vertexShader, sh.fragmentShader);
  stone.dispose();
  detail.dispose();

  const screen = Sc.makeScreen({ radius: 55, frequency: 4, seed: 7 });
  screen.dome.auto = false;
  screen.light({ toward: new THREE.Vector3(0, 0.4, -1).normalize(), share: 0.34 });
  screen.update(0.6);
  summaries.push(...summarizeObject(screen.group));
  nums.push(screen.dome.presence, screen.dome.lit);
  screen.dispose();

  for (const out of [null, 0, 90, 210]) {
    for (const s of Po.podSpots(6, out)) nums.push(s.corner, s.inset);
  }
  const hexes = G.boardHexes(7.5);
  const pods = Po.makePods({ hexes, hexSize: 7.5, heightAt: () => 0.1, seed: 11, size: 0.72 });
  pods.set({ "0,0": 3, "0,-3": [1, 4] });
  nums.push(pods.count("0,0"), pods.count("0,-3"), pods.top("0,0") ? 1 : 0);
  pods.update(0.4);
  summaries.push(...summarizeObject(pods.group));
  pods.dispose();

  const stings: number[] = [];
  const mutts = Mu.makeMuttations({
    seed: 13,
    count: 4,
    onSting: (st) => stings.push(...st.from.toArray(), ...st.at.toArray()),
  });
  const trib = new THREE.Vector3(2, 0.2, -3);
  mutts.stir();
  mutts.update(0.35, trib);
  mutts.strike();
  mutts.update(0.6, trib);
  mutts.leave();
  mutts.update(0.4, trib);
  nums.push(stings.length, ...stings);
  summaries.push(...summarizeObject(mutts.group));
  mutts.dispose();

  const swarms = Sw.makeSwarms({ seed: 17, count: 3, size: 0.15 });
  swarms.stir("t1", new THREE.Vector3(0, 0.2, -14));
  swarms.update(0.4);
  swarms.strike("t1");
  swarms.update(0.6);
  swarms.leave("t1");
  swarms.update(0.5);
  summaries.push(...summarizeObject(swarms.group));
  swarms.dispose();

  return { summaries, nums, shaders };
}

function biomeSample(B: typeof biomeIndex, kind: "paved" | "forest" | "lagoon" | "mountains") {
  const built = B.makeBiome({
    size: 7.5,
    seed: 13,
    hex: { paving: { ...FLOOR_DEFAULTS, stone: { ...FLOOR_DEFAULTS.stone, size: 64 } } },
    options: { kind },
  });
  const summaries = summarizeObject(built.group);
  const heights: number[] = [];
  for (let x = -6; x <= 6; x += 2) {
    for (let z = -6; z <= 6; z += 2) heights.push(built.heightAt(x, z));
  }
  built.setTaken([0, 3]);
  const takenVis = summarizeObject(built.group).map((s) => (s.visible ? 1 : 0));
  built.setTime(SAMPLE_HOUR, { toSun: TO_SUN });
  built.setTime(NIGHT_HOUR, { toSun: TO_SUN });
  built.update({ dt: 0.25, time: 1.5 });
  built.dispose();
  return { summaries, heights, takenVis };
}

type SectorKind = keyof typeof sectorsMod.SECTOR_BUILDERS;

function sectorSample(S: typeof sectorsMod, G: typeof geometry, kind: SectorKind, envOverrides: Partial<SectorEnv> = {}) {
  const sectorId = "N" as const;
  const all = G.boardHexes(7.5);
  const hexes = G.sectorHexes(all, sectorId);
  const env: SectorEnv = {
    id: sectorId,
    axis: G.SECTOR_AXIS[sectorId],
    size: 7.5,
    seed: 7,
    biome: { kind },
    hexes,
    neighbours: { cw: "mountains", ccw: "pond" },
    paving: { ...FLOOR_DEFAULTS, stone: { ...FLOOR_DEFAULTS.stone, size: 64 } },
    ...envOverrides,
  };
  const built = S.makeSector(env);
  const summaries = summarizeObject(built.group);
  const heights: number[] = [];
  for (const h of hexes) {
    const [cx, cz] = h.centre;
    for (const [dx, dz] of [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3]] as const) {
      heights.push(built.heightAt(cx + dx, cz + dz));
    }
  }
  built.setTaken(hexes[0]!.key, [0, 2]);
  const takenVis = summarizeObject(built.group).map((s) => (s.visible ? 1 : 0));
  built.setTime(SAMPLE_HOUR, { toSun: TO_SUN });
  built.setTime(NIGHT_HOUR, { toSun: TO_SUN });
  built.update({ dt: 0.25, t: 2.0 });
  built.dispose();
  return { name: built.name, summaries, heights, takenVis };
}

/** The daytime specks the sandbox has and the client leaves out on purpose (dust in the air, the pond's midges). */
const SPECKS = /-(dust|midges)( |$)/;

/** A sandbox sample without its specks: everything else must still match. */
function withoutSpecks<T extends { readonly summaries: readonly GeomSummary[]; readonly takenVis: readonly number[] }>(sample: T): T {
  const keep = sample.summaries.map((s) => !SPECKS.test(s.name));
  return { ...sample, summaries: sample.summaries.filter((_, i) => keep[i]), takenVis: sample.takenVis.filter((_, i) => keep[i]) };
}

function digestSectorSample(sample: ReturnType<typeof sectorSample>): string {
  const parts: string[] = [sample.name];
  for (const s of sample.summaries) {
    parts.push(`${s.name}|${s.type}|${s.visible ? 1 : 0}|${s.transform}|${s.vertices}|${s.indices}|${s.bounds ? digestNumbers(s.bounds) : "none"}|${s.hash}`);
  }
  parts.push(`heights:${digestNumbers(sample.heights)}`);
  parts.push(`taken:${digestNumbers(sample.takenVis)}`);
  return digestStrings(parts);
}

function digestBiomeSample(sample: ReturnType<typeof biomeSample>): string {
  const parts: string[] = [];
  for (const s of sample.summaries) {
    parts.push(`${s.name}|${s.type}|${s.visible ? 1 : 0}|${s.transform}|${s.vertices}|${s.indices}|${s.bounds ? digestNumbers(s.bounds) : "none"}|${s.hash}`);
  }
  parts.push(`heights:${digestNumbers(sample.heights)}`);
  parts.push(`taken:${digestNumbers(sample.takenVis)}`);
  return digestStrings(parts);
}

function digestSubmodules(sample: ReturnType<typeof fieldSubmoduleSamples>): string {
  const parts: string[] = [];
  for (const s of sample.summaries) {
    parts.push(`${s.name}|${s.type}|${s.visible ? 1 : 0}|${s.transform}|${s.vertices}|${s.indices}|${s.bounds ? digestNumbers(s.bounds) : "none"}|${s.hash}`);
  }
  parts.push(`nums:${digestNumbers(sample.nums)}`);
  parts.push(`shaders:${digestStrings(sample.shaders)}`);
  return digestStrings(parts);
}

const GOLDEN = {
  lattice: "d8b33bf933173531",
  boardPlots: "ddd279156fcc5cbf",
  layouts: "3b8280e058b91f22",
  closure: "488211d70e969a21",
  submodules: "f3c66c76203ebca6",
  biomes: {
    paved: "459522148a0f656f",
    forest: "595ec3f613eb4048",
    lagoon: "d4342e21bb92bc2b",
    mountains: "e447e8db5a43251c",
  },
  sectors: {
    plain: "beb15c1679fcb565",
    forest: "2d412cd7d56d0bb5",
    mountains: "372680d1a52be13f",
    lagoon: "3f7babd78951d66b",
    jungle: "1e6a0f8384fdd378",
    ruins: "b3c8addb0676aca8",
    pond: "292708a9ae5a3f83",
  },
} as const;

describe("Hunger Games full-size field, sectors, biomes, lattice, plots, layouts and closure", () => {
  describe.skipIf(!hasSandbox)("run side by side against sandbox", () => {
    it("hexLattice matches bit for bit", async () => {
      const sLat = (await sandbox<{ hexLattice: typeof hexLattice }>("hex/lattice.js")).hexLattice;
      expect(latticeSamples(hexLattice)).toEqual(latticeSamples(sLat));
    });

    it("board geometry, sector frame, plots, and sector plots match bit for bit", async () => {
      expect(boardPlotsSamples(geometry, sectorFrameMod, plots, sectorPlotsMod)).toEqual(
        boardPlotsSamples(
          await sandbox("field/geometry.js"),
          await sandbox("field/sector-frame.js"),
          await sandbox("hex/plots.js"),
          await sandbox("field/sector-plots.js"),
        ),
      );
    });

    it("hex and board layout resolution match sandbox JSONs", async () => {
      const sOpen = JSON.parse(readFileSync(join(REFS_ROOT, "fields/hunger-games.json"), "utf8"));
      const sDome = JSON.parse(readFileSync(join(REFS_ROOT, "fields/hunger-games-dome.json"), "utf8"));
      expect(layoutSamples(biomeLayout, fieldLayoutMod, HUNGER_GAMES_FIELD, HUNGER_GAMES_DOME_FIELD)).toEqual(
        layoutSamples(await sandbox("hex/layout.js"), await sandbox("field/layout.js"), sOpen, sDome),
      );
    });

    it("closure hex nights and transitions match sandbox bit for bit", async () => {
      const sClosure = await sandbox<{ makeClosure: typeof closureMod.makeClosure }>("field/closure.js");
      const heightAt = (x: number, z: number) => 0.1 * Math.sin(x * 0.1) + 0.05 * Math.cos(z * 0.1);
      const clientC = closureMod.makeClosure({ size: 7.5, radius: 55, seed: 7, heightAt });
      const sandC = sClosure.makeClosure({ size: 7.5, radius: 55, seed: 7, heightAt });

      clientC.set({ N: 1, SE: 2, S: 3 });
      sandC.set({ N: 1, SE: 2, S: 3 });
      for (const [x, z] of [[0, 0], [0, -13], [0, -26], [19, -11], [0, 26], [-22, -13]] as const) {
        expect(clientC.fogTop(x, z)).toBe(sandC.fogTop(x, z));
      }

      clientC.spread({ N: 2, NE: 2, SE: 3, S: 3 });
      sandC.spread({ N: 2, NE: 2, SE: 3, S: 3 });
      for (const dt of [0.5, 1.5, 2.5, 4.0]) {
        clientC.update(dt);
        sandC.update(dt);
      }
      for (const [x, z] of [[0, 0], [0, -13], [0, -26], [19, -11], [0, 26], [-22, -13]] as const) {
        expect(clientC.fogTop(x, z)).toBe(sandC.fogTop(x, z));
      }
      expect(clientC.nights).toEqual(sandC.nights);
      clientC.dispose();
      sandC.dispose();
    });

    it("apron, capitol-stone, screen, pods, muttations, and swarms match bit for bit", async () => {
      const client = fieldSubmoduleSamples(apronMod, capitolStoneMod, screenMod, podsMod, muttationsMod, swarmsMod, geometry);
      const sand = fieldSubmoduleSamples(
        await sandbox("field/apron.js"),
        await sandbox("field/capitol-stone.js"),
        await sandbox("field/screen.js"),
        await sandbox("field/pods.js"),
        await sandbox("field/muttations.js"),
        await sandbox("field/swarms.js"),
        await sandbox("field/geometry.js"),
      );
      expect(client).toEqual(sand);
    }, 30_000);

    it.each(["paved", "forest", "lagoon", "mountains"] as const)("single-hex biome %s matches bit for bit", async (kind) => {
      const sBiomes = await sandbox<typeof biomeIndex>("hex/biomes/index.js");
      expect(biomeSample(biomeIndex, kind)).toEqual(withoutSpecks(biomeSample(sBiomes, kind)));
    }, 30_000);

    it.each(["plain", "forest", "mountains", "lagoon", "jungle", "ruins", "pond"] as const)(
      "sector %s merged geometry, heights, and slot visibility match bit for bit",
      async (kind) => {
        const sSectors = await sandbox<typeof sectorsMod>("field/sectors/index.js");
        const sGeom = await sandbox<typeof geometry>("field/geometry.js");
        expect(sectorSample(sectorsMod, geometry, kind)).toEqual(withoutSpecks(sectorSample(sSectors, sGeom, kind)));
      },
      60_000,
    );
  });

  // ---------- golden hashes (run without references/) ----------

  it("lattice matches golden hash", () => {
    expect(digestNumbers(latticeSamples(hexLattice))).toBe(GOLDEN.lattice);
  });

  it("board geometry, sector frame, plots, and sector plots match golden hash", () => {
    expect(digestNumbers(boardPlotsSamples(geometry, sectorFrameMod, plots, sectorPlotsMod))).toBe(GOLDEN.boardPlots);
  });

  it("hex and field layouts match golden hash", () => {
    expect(digestStrings(layoutSamples(biomeLayout, fieldLayoutMod, HUNGER_GAMES_FIELD, HUNGER_GAMES_DOME_FIELD))).toBe(GOLDEN.layouts);
  });

  it("closure hex nights and transitions match golden hash", () => {
    expect(digestNumbers(closureSamples(closureMod))).toBe(GOLDEN.closure);
  });

  it("field submodules (apron, capitol-stone, screen, pods, muttations, swarms) match golden hash", () => {
    expect(digestSubmodules(fieldSubmoduleSamples(apronMod, capitolStoneMod, screenMod, podsMod, muttationsMod, swarmsMod, geometry))).toBe(GOLDEN.submodules);
  }, 30_000);

  it.each(["paved", "forest", "lagoon", "mountains"] as const)("single-hex biome %s matches golden hash", (kind) => {
    expect(digestBiomeSample(biomeSample(biomeIndex, kind))).toBe(GOLDEN.biomes[kind]);
  }, 30_000);

  it.each(["plain", "forest", "mountains", "lagoon", "jungle", "ruins", "pond"] as const)(
    "sector %s matches golden hash",
    (kind) => {
      expect(digestSectorSample(sectorSample(sectorsMod, geometry, kind))).toBe(GOLDEN.sectors[kind]);
    },
    60_000,
  );

  // ---------- assets, alphaToCoverage option, and createField API ----------

  it("all four 4k sky HDR assets exist at the Vite asset URLs", () => {
    for (const url of Object.values(SKY_URLS)) {
      expect(existsSync(fileURLToPath(url))).toBe(true);
    }
  });

  it("jungle sector honours alphaToCoverage option (defaulting to true) without reading location", () => {
    const all = geometry.boardHexes(7.5);
    const hexes = geometry.sectorHexes(all, "S");
    const base: SectorEnv = {
      id: "S",
      axis: geometry.SECTOR_AXIS.S,
      size: 7.5,
      seed: 7,
      biome: { kind: "jungle" },
      hexes,
      paving: { ...FLOOR_DEFAULTS, stone: { ...FLOOR_DEFAULTS.stone, size: 64 } },
    };
    const countA2C = (sec: ReturnType<typeof sectorsMod.makeSector>) => {
      let on = 0;
      let off = 0;
      sec.group.traverse((o) => {
        if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial && o.material.alphaTest > 0) {
          if (o.material.alphaToCoverage) on++;
          else off++;
        }
      });
      return { on, off };
    };
    const def = sectorsMod.makeSector(base);
    const off = sectorsMod.makeSector({ ...base, alphaToCoverage: false });
    expect(countA2C(def).on).toBeGreaterThan(0);
    expect(countA2C(def).off).toBe(0);
    expect(countA2C(off).on).toBe(0);
    expect(countA2C(off).off).toBeGreaterThan(0);
    def.dispose();
    off.dispose();
  }, 60_000);

  it("createField builds the typed arena with CastSeat looks, orb detail tiers, pods, swarms, and post.hexFog", () => {
    const baked = new THREE.Texture();
    let shadowInvalidations = 0;
    const ctx: fieldMod.FieldContext = {
      bakeEnvironment: () => baked,
      invalidateShadows: () => { shadowInvalidations++; },
    };
    const cast: CastSeat[] = [
      { seat: { seatId: "t1", contestantId: "t1", displayName: "Tribute 1", agentKind: "ai" }, look: LOOKS.jade },
      { seat: { seatId: "t2", contestantId: "t2", displayName: "Tribute 2", agentKind: "ai" }, look: LOOKS.basalt },
    ];
    // Strip HDR picture URLs so Node doesn't fire XHR/fetch via HDRLoader, and build plain sectors for speed.
    const times = Object.fromEntries(
      Object.entries(HUNGER_GAMES_DOME_FIELD.times ?? {}).map(([k, v]) => {
        const { picture: _pic, ...rest } = v;
        return [k, rest];
      }),
    );
    const field = fieldMod.createField(
      ctx,
      {
        ...HUNGER_GAMES_DOME_FIELD,
        times,
        sectors: { N: { kind: "plain" }, NE: { kind: "plain" }, SE: { kind: "plain" }, S: { kind: "plain" }, SW: { kind: "plain" }, NW: { kind: "plain" } },
      },
      { cast },
    );
    expect(field.post.hexFog).toBe(field.closure.fog);
    expect(field.screen).not.toBeNull();
    expect(shadowInvalidations).toBeGreaterThanOrEqual(1);

    // Tributes built from CastSeat looks; dead tributes omitted.
    field.setTributes([
      { id: "t1", hex: "0,0", slot: 1, alive: true },
      { id: "t2", hex: "0,-1", slot: 0, alive: true },
    ]);
    expect(field.orbs.size).toBe(2);
    field.setTributes([
      { id: "t1", hex: "0,0", slot: 1, alive: true },
      { id: "t2", hex: "0,-1", slot: 0, alive: false },
    ]);
    expect(field.orbs.size).toBe(1);

    // Orb detail spheres swap across near/mid/far camera distances.
    const cam = new THREE.PerspectiveCamera(45, 16 / 9, 0.1, 200);
    const orbBody = field.orbs.get("t1")!.orb.body;
    cam.position.set(0, 1.5, 3);
    cam.lookAt(0, 1, 0);
    cam.updateMatrixWorld(true);
    field.update({ dt: 0.05, camera: cam, height: 1080 });
    const nearGeo = orbBody.geometry;
    cam.position.set(0, 20, 90);
    cam.lookAt(0, 1, 0);
    cam.updateMatrixWorld(true);
    field.update({ dt: 0.05, camera: cam, height: 1080 });
    const farGeo = orbBody.geometry;
    expect(nearGeo).not.toBe(farGeo);
    expect(nearGeo.getAttribute("position").count).toBeGreaterThan(farGeo.getAttribute("position").count);

    // Pods, carry, swarms, closure, time switching.
    field.setPods({ "0,0": 2, "0,-2": 1 });
    expect(field.pods.count("0,0")).toBe(2);
    const carriedPos = field.carry("t1", 2.5, -1.5);
    expect(carriedPos.x).toBe(2.5);
    expect(carriedPos.z).toBe(-1.5);

    field.swarms.stir("t1", carriedPos.clone());
    field.closure.set({ N: 2 });
    expect(field.closure.nights.N).toBe(2);
    field.setTime("night");
    field.update({ dt: 0.25, camera: cam, height: 1080 });

    field.dispose();
  }, 30_000);
});
