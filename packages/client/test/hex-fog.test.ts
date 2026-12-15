import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  HEX_FOG_DEFAULTS,
  HexFogPass,
  hexBearing,
  hexCentre,
  hexDistance,
  hexKey,
  landUnder,
  makeHexFog,
  noiseVolume,
  parseHex,
  type DepthSource,
  type HexFog,
  type HexFogUniforms,
  type HexKey,
} from "../src/stage/kit/hex-fog/hex-fog.ts";
import { COMPOSITE, LOW, MARCH, VERT } from "../src/stage/kit/hex-fog/shaders.ts";

/**
 * The hex-cell fog kit, ported from the 3D sandbox (`references/wereolf/js/field/closure.js`), must match the
 * sandbox's shaders, uniforms, ground sampling, noise volume and per-cell data texture bit for bit. Where the
 * sandbox is checked out beside the repo, both sides run on the same inputs and compare directly; the golden
 * hashes keep the port verified without `references/`.
 */

const SANDBOX_DIR = join(import.meta.dirname, "../../../references/wereolf/js/");
const SANDBOX_CLOSURE = join(SANDBOX_DIR, "field/closure.js");
const hasSandbox = existsSync(SANDBOX_CLOSURE);

const SECTORS = ["N", "NE", "SE", "S", "SW", "NW"] as const;
type Sector = (typeof SECTORS)[number];

/** Exact sandbox sector-nights → per-hex age mapping (belongs to the game module, mirrored here for parity tests). */
function sectorNightsToHexAges(closed: Partial<Record<Sector, number>>): Map<HexKey, number> {
  const out = new Map<HexKey, number>();
  for (let q = -4; q <= 4; q++) {
    for (let r = -4; r <= 4; r++) {
      const k = hexKey(q, r);
      const dist = hexDistance(k);
      if (dist < 1 || dist > 4) continue;
      const sector = SECTORS[Math.floor(((hexBearing(k) + 30 + 1e-6) % 360) / 60) % 6]!;
      const n = Math.max(0, Number(closed[sector]) || 0);
      const age = dist === 4 ? (n > 0 ? Math.min(3.5, n + 1.5) : 0) : Math.max(0, Math.min(3.5, n - (3 - dist)));
      if (age > 0) out.set(k, age);
    }
  }
  return out;
}

/** Deterministic non-flat terrain for testing ground height sampling and `fogTop`. */
const heightAt = (x: number, z: number): number =>
  Math.sin(x * 0.08) * 1.4 + Math.cos(z * 0.07) * 1.1 + Math.sin((x + z) * 0.15) * 0.6;

/** Exact SHA-256 (16 hex chars) of double-precision numbers. */
function digestNumbers(values: Iterable<number> | ArrayLike<number>): string {
  const arr = Float64Array.from(values as ArrayLike<number>);
  return createHash("sha256").update(new Uint8Array(arr.buffer)).digest("hex").slice(0, 16);
}

/** Exact SHA-256 (16 hex chars) of UTF-8 text. */
function digestText(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex").slice(0, 16);
}

function serializeUniform(v: unknown): string {
  if (v instanceof THREE.Data3DTexture) {
    const img = v.image as { width: number; height: number; depth: number; data: Uint8Array };
    return `Data3DTexture(${img.width}x${img.height}x${img.depth},${digestNumbers(img.data)})`;
  }
  if (v instanceof THREE.DataTexture) {
    const img = v.image as { width: number; height: number; data: ArrayLike<number> };
    return `DataTexture(${img.width}x${img.height},${v.type},${digestNumbers(img.data)})`;
  }
  if (v instanceof THREE.Texture) return "Texture";
  if (typeof v === "object" && v !== null && "toArray" in v) {
    return JSON.stringify((v as { toArray(): number[] }).toArray());
  }
  return JSON.stringify(v ?? null);
}

function snapshotUniforms(uniforms: Record<string, { value: unknown }>): string[] {
  return Object.keys(uniforms)
    .sort()
    .map((k) => `${k}=${serializeUniform(uniforms[k]?.value)}`);
}

const FOG_TOP_PROBES: readonly (readonly [number, number, number])[] = [
  [0, 0, 0],
  [0, -22, 0],
  [0, -22, 1.5],
  [12, -18, 0],
  [12, -18, 2.0],
  [-15, 14, 0],
  [24, 10, 1.2],
  [0, -40, 0],
];

const OPTIONS = { size: 7.5, radius: 48.7, seed: 7, heightAt, scale: 0.5 } as const;

interface SandboxClosure {
  readonly uniforms: HexFogUniforms;
  readonly any: boolean;
  fogTop(x: number, z: number, reach?: number): number;
  set(closed?: Partial<Record<Sector, number>>): void;
  spread(closed: Partial<Record<Sector, number>>): void;
  surge(key: string): void;
  light(lighting: { sun?: THREE.Color; ambient?: THREE.Color; toSun?: THREE.Vector3 }): void;
  update(dt: number): void;
  pass(camera: THREE.PerspectiveCamera): { readonly k: number; enabled: boolean; dispose(): void };
  dispose(): void;
}

function runScenario(
  fog: Pick<HexFog, "uniforms" | "any" | "fogTop" | "surge" | "light" | "update">,
  applySet: (closed: Partial<Record<Sector, number>>) => void,
  applySpread: (closed: Partial<Record<Sector, number>>) => void,
) {
  const cellBytes = (): number[] => Array.from((fog.uniforms.uCells.value.image as { data: Float32Array }).data);
  const tops = (): number[] =>
    FOG_TOP_PROBES.map(([x, z, reach]) => {
      const y = fog.fogTop(x, z, reach);
      return Number.isFinite(y) ? y : -999999;
    });

  const frames: {
    readonly cells: number[];
    readonly any: boolean;
    readonly time: number;
    readonly tops: number[];
  }[] = [];

  const capture = () => {
    frames.push({
      cells: cellBytes(),
      any: fog.any,
      time: fog.uniforms.uTime.value,
      tops: tops(),
    });
  };

  // 1. Immediate set, then clear
  applySet({ N: 1, SE: 2, SW: 3, NE: 4 });
  capture();
  applySet({});
  capture();

  // 2. Multi-night animated spread with a mid-spread surge
  applySpread({ N: 1 });
  capture();
  for (const dt of [0.5, 0.5, 1.0, 0.2, 0.3, 1.5, 2.0, 3.5]) {
    fog.update(dt);
    capture();
  }

  applySpread({ N: 2, NE: 1 });
  fog.surge("0,-3");
  capture();
  for (const dt of [0.4, 0.4, 0.6, 1.0, 1.2, 1.0, 2.0, 3.5]) {
    fog.update(dt);
    capture();
  }

  applySpread({ N: 3, NE: 2, SW: 1 });
  capture();
  for (const dt of [0.5, 1.7, 0.5, 2.5, 5.0]) {
    fog.update(dt);
    capture();
  }

  applySpread({ N: 4, NE: 3, SW: 2 });
  capture();
  for (const dt of [1.0, 3.0, 4.0]) {
    fog.update(dt);
    capture();
  }

  // 3. Lighting update
  fog.light({
    sun: new THREE.Color("#ffc98c"),
    ambient: new THREE.Color("#b8c4e0"),
    toSun: new THREE.Vector3(0.4, 0.6, -0.7).normalize(),
  });

  return {
    frames,
    uniforms: snapshotUniforms(fog.uniforms as unknown as Record<string, { value: unknown }>),
  };
}

function geometryNumbers(): number[] {
  const out: number[] = [];
  for (let q = -4; q <= 4; q++) {
    for (let r = -4; r <= 4; r++) {
      const k = hexKey(q, r);
      const p = parseHex(k);
      const [cx, cz] = hexCentre(k, 7.5);
      out.push(p.q, p.r, hexDistance(k), cx, cz, hexBearing(k));
    }
  }
  return out;
}

describe("hex-fog kit", () => {
  it("preserves the 4 Dec depth-edge invariants in the shaders", () => {
    expect(LOW).toContain("((cell.x + cell.y) & 1) == 1");
    expect(LOW).toContain("texelFetch(tDepth");
    expect(MARCH).toContain("texelFetch(tLow");
    expect(MARCH).toContain("vec2(textureSize(tDepth, 0))");
    expect(COMPOSITE).toContain("texelFetch(tDepth, p, 0)");
    expect(COMPOSITE).toContain("texelFetch(tLow, c, 0)");
    expect(COMPOSITE).toContain("texelFetch(tFog, c, 0)");
    expect(COMPOSITE).toContain("texelFetch(tDiffuse, p, 0)");
    expect(COMPOSITE).toContain("mix(best, fog / max(sum, 1e-12), smoothstep(0.02, 0.2, alike))");
    expect(COMPOSITE).toContain("if (any(isnan(fog)) || any(isinf(fog))) fog = vec4(0.0, 0.0, 0.0, 1.0);");
  });

  it("matches golden hashes without needing references/", () => {
    const fog = makeHexFog(OPTIONS);
    const initialUniforms = snapshotUniforms(fog.uniforms as unknown as Record<string, { value: unknown }>);
    const run = runScenario(
      fog,
      (closed) => fog.set(sectorNightsToHexAges(closed)),
      (closed) => fog.spread(sectorNightsToHexAges(closed)),
    );
    const ground = landUnder(heightAt, OPTIONS.radius);
    const noise = noiseVolume(32, 11 + OPTIONS.seed);

    const hashes = {
      shaders: digestText([VERT, MARCH, LOW, COMPOSITE].join("\n")),
      geometry: digestNumbers(geometryNumbers()),
      noise: digestNumbers((noise.image as { data: Uint8Array }).data),
      ground: digestNumbers([...(ground.texture.image as { data: Uint16Array }).data, ground.reach, ground.top]),
      initialUniforms: digestText(initialUniforms.join("\n")),
      finalUniforms: digestText(run.uniforms.join("\n")),
      cells: digestNumbers(run.frames.flatMap((f) => [...f.cells, f.any ? 1 : 0, f.time])),
      tops: digestNumbers(run.frames.flatMap((f) => f.tops)),
    };

    expect(hashes).toEqual({
      shaders: "a435dcfda3369071",
      geometry: "8041828f4d1c7705",
      noise: "9795a738b342a836",
      ground: "fc4de703687abe38",
      initialUniforms: "39cf1b91028191d1",
      finalUniforms: "6f25c223430d9b57",
      cells: "5c9af004bee6f51b",
      tops: "27c6dd323cf4cfc7",
    });

    ground.texture.dispose();
    noise.dispose();
    fog.dispose();
  });

  it("rounds k to a whole divisor 1–4, sizes targets on whole pixels, and reads depth only from DepthSource", () => {
    const cam = new THREE.PerspectiveCamera(40, 16 / 9, 0.05, 900);
    cam.position.set(10, 12, 20);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();

    const scales: readonly (readonly [number, number])[] = [
      [1, 1],
      [0.5, 2],
      [0.49, 2],
      [0.33, 3],
      [0.25, 4],
      [0.1, 4],
      [2, 1],
      [0, 4],
      [Number.NaN, 2],
    ];
    for (const [scale, expectedK] of scales) {
      const fog = makeHexFog({ size: 7.5, radius: 48.7, scale });
      const pass = fog.pass(cam, { texture: null });
      expect(pass.k).toBe(expectedK);
      expect(fog.uniforms.uK.value).toBe(expectedK);
      fog.dispose();
    }

    const fog = makeHexFog({ size: 7.5, radius: 48.7, scale: 0.5 });
    const tapDepth = new THREE.DepthTexture(100, 50);
    const bufferDepth = new THREE.DepthTexture(100, 50);
    const tap: DepthSource = { texture: tapDepth };
    const pass = fog.pass(cam, tap);
    expect(pass).toBeInstanceOf(HexFogPass);
    expect(pass.enabled).toBe(false);

    fog.set(new Map([["0,-3", 1]]));
    expect(pass.enabled).toBe(true);
    pass.show(false);
    expect(pass.enabled).toBe(false);
    pass.show(true);
    expect(pass.enabled).toBe(true);

    // Fractional composer size (1571 * 1.5 = 2356.5 -> floor 2356 -> ceil(2356 / 2) = 1178)
    pass.setSize(1571 * 1.5, 883 * 1.5);
    const targets: THREE.WebGLRenderTarget[] = [];
    const mockRenderer = {
      setRenderTarget(rt: THREE.WebGLRenderTarget | null) {
        if (rt) targets.push(rt);
      },
      render() {},
    } as unknown as THREE.WebGLRenderer;
    const readBuffer = new THREE.WebGLRenderTarget(100, 50, { depthTexture: bufferDepth });
    const writeBuffer = new THREE.WebGLRenderTarget(100, 50);

    pass.render(mockRenderer, writeBuffer, readBuffer);

    // Must read scene depth from DepthSource, never readBuffer.depthTexture
    expect(fog.uniforms.tDepth.value).toBe(tapDepth);
    expect(fog.uniforms.tDepth.value).not.toBe(bufferDepth);
    expect(targets[0]!.width).toBe(1178);
    expect(targets[0]!.height).toBe(662);
    expect(targets[1]!.width).toBe(1178);
    expect(targets[1]!.height).toBe(662);
    expect(targets[2]).toBe(writeBuffer);

    readBuffer.dispose();
    writeBuffer.dispose();
    tapDepth.dispose();
    bufferDepth.dispose();
    // Double dispose (stage.drop + place.dispose) is safe
    pass.dispose();
    fog.dispose();
  });

  it("supports explicit per-hex wait override in spread() for multi-ring jumps", () => {
    const fog = makeHexFog(OPTIONS);
    const ages = sectorNightsToHexAges({ N: 2 });
    const wait = new Map<HexKey, number>();
    for (const k of ages.keys()) {
      if (hexDistance(k) <= 3) wait.set(k, 2.2);
    }
    fog.spread(ages, { wait });
    // After 1.0 s, ring-2 hex ("0,-2") is still waiting because wait=2.2 (whereas default inner wait is 0.6)
    fog.update(1.0);
    const data = (fog.uniforms.uCells.value.image as { data: Float32Array }).data;
    const at = ((-2 + 8) * 16 + (0 + 8)) * 4;
    expect(data[at + 1]).toBe(0);
    fog.dispose();
  });
});

describe.skipIf(!hasSandbox)("hex-fog kit, side by side with the sandbox", () => {
  it("has the exact same VERT, MARCH, LOW and COMPOSITE shader sources", () => {
    const source = readFileSync(SANDBOX_CLOSURE, "utf8");
    const extract = (name: string) => source.match(new RegExp(`const ${name} = /\\* glsl \\*/ \`([\\s\\S]*?)\`;`))?.[1];
    expect(VERT).toBe(extract("VERT"));
    expect(MARCH).toBe(extract("MARCH"));
    expect(LOW).toBe(extract("LOW"));
    expect(COMPOSITE).toBe(extract("COMPOSITE"));
  });

  it("has the exact same look defaults", async () => {
    const mod = (await import(/* @vite-ignore */ SANDBOX_CLOSURE)) as { CLOSURE_DEFAULTS: Record<string, unknown> };
    expect(HEX_FOG_DEFAULTS).toEqual(mod.CLOSURE_DEFAULTS);
  });

  it("has the exact same generic hex geometry values", async () => {
    const geom = (await import(/* @vite-ignore */ join(SANDBOX_DIR, "field/geometry.js"))) as {
      key(q: number, r: number): string;
      parse(k: string): { q: number; r: number };
      distance(a: string, b: string): number;
      centreOf(k: string, size: number): [number, number];
      bearing(k: string): number;
      CORNUCOPIA: string;
    };
    const expected: number[] = [];
    for (let q = -4; q <= 4; q++) {
      for (let r = -4; r <= 4; r++) {
        const k = geom.key(q, r);
        const p = geom.parse(k);
        const [cx, cz] = geom.centreOf(k, 7.5);
        expected.push(p.q, p.r, geom.distance(k, geom.CORNUCOPIA), cx, cz, geom.bearing(k));
      }
    }
    expect(geometryNumbers()).toEqual(expected);
  });

  it("produces the exact same 3D noise volume as js/fog.js", async () => {
    const sandboxFog = (await import(/* @vite-ignore */ join(SANDBOX_DIR, "fog.js"))) as {
      noiseVolume(size?: number, seed?: number): THREE.Data3DTexture;
    };
    const mine = noiseVolume(32, 18);
    const theirs = sandboxFog.noiseVolume(32, 18);
    expect(Array.from((mine.image as { data: Uint8Array }).data)).toEqual(
      Array.from((theirs.image as { data: Uint8Array }).data),
    );
    mine.dispose();
    theirs.dispose();
  });

  it("matches the sandbox uniforms, ground map, cell data texture and fogTop bit for bit across set, spread, surge and update", async () => {
    const mod = (await import(/* @vite-ignore */ SANDBOX_CLOSURE)) as {
      makeClosure(options: Record<string, unknown>): SandboxClosure;
    };
    const mine = makeHexFog(OPTIONS);
    const theirs = mod.makeClosure(OPTIONS);

    // Initial uniforms (includes ground map, noise volume, defaults, uRadius, uTop, etc.)
    expect(snapshotUniforms(mine.uniforms as unknown as Record<string, { value: unknown }>)).toEqual(
      snapshotUniforms(theirs.uniforms as unknown as Record<string, { value: unknown }>),
    );

    const mineRun = runScenario(
      mine,
      (closed) => mine.set(sectorNightsToHexAges(closed)),
      (closed) => mine.spread(sectorNightsToHexAges(closed)),
    );
    const theirsRun = runScenario(
      theirs,
      (closed) => theirs.set(closed),
      (closed) => theirs.spread(closed),
    );

    expect(mineRun.frames.length).toBe(theirsRun.frames.length);
    for (let i = 0; i < mineRun.frames.length; i++) {
      expect(mineRun.frames[i], `frame ${i}`).toEqual(theirsRun.frames[i]);
    }
    expect(mineRun.uniforms).toEqual(theirsRun.uniforms);

    // Also verify 0 -> 2 jump matches sandbox bit for bit when explicit wait is supplied
    const mineJump = makeHexFog(OPTIONS);
    const theirsJump = mod.makeClosure(OPTIONS);
    const ages = sectorNightsToHexAges({ S: 2 });
    const wait = new Map<HexKey, number>();
    for (const k of ages.keys()) if (hexDistance(k) <= 3) wait.set(k, 2.2);
    mineJump.spread(ages, { wait });
    theirsJump.spread({ S: 2 });
    for (const dt of [0.5, 1.0, 1.0, 2.0, 5.0]) {
      mineJump.update(dt);
      theirsJump.update(dt);
      expect(Array.from((mineJump.uniforms.uCells.value.image as { data: Float32Array }).data)).toEqual(
        Array.from((theirsJump.uniforms.uCells.value.image as { data: Float32Array }).data),
      );
    }

    mine.dispose();
    theirs.dispose();
    mineJump.dispose();
    theirsJump.dispose();
  });
});
