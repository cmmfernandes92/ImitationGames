import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { join } from "node:path";
import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { Builder } from "../src/stage/kit/builder.ts";
import * as wallFrame from "../src/stage/kit/building/wall-frame.ts";
import * as geodesic from "../src/stage/kit/geometry/geodesic.ts";
import * as stripLight from "../src/stage/kit/lighting/strip-light.ts";
import * as localMirror from "../src/stage/kit/surfaces/local-mirror.ts";
import * as polishedFloor from "../src/stage/kit/surfaces/polished-floor.ts";
import type { HonedMaps } from "../src/stage/kit/textures.ts";

/**
 * Shared fixture kit (geodesic dome lattice, strip lights, wall frames, local mirror, polished stone floor),
 * compared bit for bit against the sandbox modules they were ported from, with golden hashes so parity stays
 * checked when `references/` is absent.
 */

vi.mock("../../../references/wereolf/js/baked.js", () => ({ baked: (_name: string, make: unknown) => make }));
const SANDBOX = join(import.meta.dirname, "../../../references/wereolf/js/");
const hasSandbox = existsSync(SANDBOX);
const sandbox = async <T>(file: string): Promise<T> => (await import(/* @vite-ignore */ join(SANDBOX, file))) as T;

function digest(values: Iterable<number>): string {
  const all = Float64Array.from(values);
  return createHash("sha256").update(new Uint8Array(all.buffer)).digest("hex").slice(0, 16);
}

function digestStrings(parts: readonly string[]): string {
  return createHash("sha256").update(parts.join("\n")).digest("hex").slice(0, 16);
}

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
}

function dummyHonedMaps(): HonedMaps {
  return {
    map: new THREE.Texture() as THREE.CanvasTexture,
    rough: new THREE.Texture() as THREE.CanvasTexture,
    normal: new THREE.Texture() as THREE.CanvasTexture,
  };
}

function geodesicSamples(G: typeof geodesic): number[] {
  const out: number[] = [];
  for (const freq of [3, 6]) {
    const d = G.geodesicDome(freq);
    out.push(d.cells.length, d.nodes.length, d.edges.length);
    for (const n of d.nodes) out.push(n[0], n[1], n[2]);
    for (const e of d.edges) out.push(e.a, e.b, e.rim ? 1 : 0);
    for (const c of d.cells) out.push(c.centre[0], c.centre[1], c.centre[2], c.sides, c.cut ? 1 : 0, c.corners.length, ...c.corners);
    for (const ring of d.around) {
      out.push(ring.length);
      for (const l of ring) out.push(l.edge, l.node);
    }
  }
  return out;
}

function wallFrameSamples(WF: typeof wallFrame, B: typeof Builder): number[] {
  const out: number[] = [];
  const b = new B(17);
  const M = {
    stone: new THREE.MeshStandardMaterial({ name: "stone" }),
    trim: new THREE.MeshStandardMaterial({ name: "trim" }),
    glow: new THREE.MeshStandardMaterial({ name: "glow" }),
  };
  const lamps: wallFrame.FrameLamp[] = [];
  const { lamp, wall } = WF.makeFrames(b, M, { lamps });
  const W = wall([-4, -3], [0, 1], [1, 0]);
  W.courses("stone", [0, 6], [0, 9], [-0.4, 0], 3);
  W.block("trim", [1, 2.2], [0.1, 8.8], [0, 0.5], 0.01);
  W.sheet("stone", [[2.4, 0.3], [4.8, 0.3], [4.8, 5.2], [2.4, 2.1]], 0, 0.12);
  W.face("trim", [[2.4, 2.1, 0.12], [4.8, 5.2, 0.12], [4.8, 5.4, 0.04], [2.4, 2.3, 0.04]], [0, -1, 1]);
  W.lamp("glow", [2.3, 0.8, 0.2], [2.3, 8.2, 0.2], 0.06, [1, 0, 1]);
  lamp("glow", [-1, 9, -1], [1, 9, 1], 0.05, [0, -1, 0], false);
  const group = b.build("test-wall");
  group.children.forEach((child) => {
    const mesh = child as THREE.Mesh;
    pushGeom(out, mesh.geometry);
    mesh.geometry.dispose();
  });
  out.push(lamps.length);
  for (const l of lamps) out.push(...l.a, ...l.b, l.width, l.length, ...l.facing, l.lights ? 1 : 0, ...l.basis.elements);
  for (const m of Object.values(M)) m.dispose();
  return out;
}

function floorGeometrySamples(PF: typeof polishedFloor): number[] {
  const out: number[] = [];
  const textures = dummyHonedMaps();
  const f1 = PF.makePolishedFloor({ textures, size: [12, 18], centre: [1, -2], y: 0.05, tile: 1.22, brass: { x: [-4, 4], z: [0] } });
  const f2 = PF.makePolishedFloor({
    textures,
    outline: [[-4, -3], [4, -3], [5, 2], [-3, 4]],
    holes: [[[-1, -1], [1, -1], [1, 1], [-1, 1]]],
    rings: { bands: [{ to: 1.5, count: 0, shade: 0.9, brass: true }, { to: 3.5, count: 12, turn: 0.25, haze: 0.6 }] },
  });
  for (const f of [f1, f2]) {
    pushGeom(out, f.mesh.geometry);
    out.push(...f.mesh.position.toArray());
    f.dispose();
  }
  return out;
}

function fixtureShaders(SL: typeof stripLight, PF: typeof polishedFloor): string[] {
  const val = (v: unknown): string => {
    if (v instanceof THREE.Texture) return "texture";
    if (Array.isArray(v)) return `[${v.map(val).join(",")}]`;
    if (v instanceof Float32Array) return JSON.stringify(Array.from(v));
    if (typeof v === "object" && v !== null && "toArray" in v) return JSON.stringify((v as { toArray(): number[] }).toArray());
    return JSON.stringify(v ?? null);
  };
  const compiled = (m: THREE.Material): string[] => {
    const lib = THREE.ShaderLib.standard;
    const shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: lib.vertexShader, fragmentShader: lib.fragmentShader } as THREE.WebGLProgramParametersWithUniforms;
    m.onBeforeCompile(shader, undefined as never);
    const uniforms = Object.entries(shader.uniforms).sort(([a], [b]) => a.localeCompare(b)).map(([k, u]) => `${k}=${val(u.value)}`);
    const cacheKey = Object.hasOwn(m, "customProgramCacheKey") ? m.customProgramCacheKey() : "";
    return [cacheKey, JSON.stringify(m.defines ?? null), ...uniforms, shader.vertexShader, shader.fragmentShader];
  };
  const strips = SL.makeStripLights([
    { a: [-2, 1, 0], b: [-2, 8, 0], facing: [1, 0, 1], color: new THREE.Color("#ffe4bf") },
    { a: [0, 3, -4], b: [3, 5, -4], color: new THREE.Color("#ffd2a0") },
  ], { range: 6, gain: 2.4, glare: 3, near: 0.3, ambient: { color: "#ffe2c4", gain: 0.8 } });
  const baseMat = new THREE.MeshStandardMaterial({ name: "wall", roughness: 0.34 });
  baseMat.customProgramCacheKey = () => "wall";
  const litMat = strips.apply(baseMat);
  const textures = dummyHonedMaps();
  const gridFloor = PF.makePolishedFloor({ textures, tile: 1.22, brass: { x: [-4, 4], every: [0, 2], phase: [0, 1] } });
  const ringFloor = PF.makePolishedFloor({ textures, taps: 5, rings: { bands: [{ to: 1.2, brass: true }, { to: 3, count: 8, turn: 0.1, shade: 0.8, haze: 0.5 }] } });
  const out = [...compiled(litMat), ...compiled(gridFloor.material), ...compiled(ringFloor.material)];
  litMat.dispose();
  gridFloor.dispose();
  ringFloor.dispose();
  return out;
}

const GOLDEN = {
  geodesic: "f40d56e4e386b443",
  wallFrame: "2f552ba2aa9a67f0",
  floorGeometry: "78b292757b643956",
  shaders: "c0033d5c3b84b67f",
};

describe("shared fixture kit, against the sandbox it was ported from", () => {
  describe.skipIf(!hasSandbox)("run side by side", () => {
    it("geodesic dome lattice matches bit for bit", async () => {
      expect(geodesicSamples(geodesic)).toEqual(geodesicSamples(await sandbox("arena/geodesic.js")));
    });
    it("wall-frame geometry and lamp records match bit for bit", async () => {
      const sBuilder = (await sandbox<{ Builder: typeof Builder }>("room/builder.js")).Builder;
      expect(wallFrameSamples(wallFrame, Builder)).toEqual(wallFrameSamples(await sandbox("arena/wall-frame.js"), sBuilder));
    });
    it("polished floor grid, outline/holes, and ring geometries match bit for bit", async () => {
      expect(floorGeometrySamples(polishedFloor)).toEqual(floorGeometrySamples(await sandbox("arena/polished-floor.js")));
    });
    it("strip-light and polished-floor compiled shaders match character for character", async () => {
      expect(fixtureShaders(stripLight, polishedFloor)).toEqual(fixtureShaders(await sandbox("arena/strip-light.js"), await sandbox("arena/polished-floor.js")));
    });
  });

  it("geodesic matches golden hash", () => {
    expect(digest(geodesicSamples(geodesic))).toBe(GOLDEN.geodesic);
  });
  it("wall-frame matches golden hash", () => {
    expect(digest(wallFrameSamples(wallFrame, Builder))).toBe(GOLDEN.wallFrame);
  });
  it("polished-floor geometry matches golden hash", () => {
    expect(digest(floorGeometrySamples(polishedFloor))).toBe(GOLDEN.floorGeometry);
  });
  it("strip-light and polished-floor shaders match golden hash", () => {
    expect(digestStrings(fixtureShaders(stripLight, polishedFloor))).toBe(GOLDEN.shaders);
  });
  it("local-mirror manages height, layer, and target settings", () => {
    const mirror = localMirror.makeLocalMirror({ y: 0.25, layer: 9, scale: 0.5 });
    expect(mirror.y).toBe(0.25);
    expect(mirror.layer).toBe(9);
    mirror.y = 0.5;
    expect(mirror.y).toBe(0.5);
    const parent = new THREE.Group();
    const child = new THREE.Mesh();
    parent.add(child);
    mirror.show(parent, true);
    expect(child.layers.isEnabled(9)).toBe(true);
    mirror.show(parent, false);
    expect(child.layers.isEnabled(9)).toBe(false);
    mirror.dispose();
  });
});
