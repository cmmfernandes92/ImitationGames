import { createHash } from "node:crypto";
import * as THREE from "three";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { describe as describeResult, isTypedArray, type EntryHeader } from "../src/assets/codec.ts";
import { assets } from "../src/assets/store.ts";
import { boardHexes, SECTOR_AXIS, sectorHexes } from "../src/modules/hunger-games/board/geometry.ts";
import { makeForestSector } from "../src/modules/hunger-games/places/arena/sectors/forest/index.ts";
import { forestGeometry } from "../src/modules/hunger-games/places/arena/sectors/forest/recipes/geometry.ts";
import { makeJungleSector } from "../src/modules/hunger-games/places/arena/sectors/jungle/index.ts";
import { jungleGeometry } from "../src/modules/hunger-games/places/arena/sectors/jungle/recipes/geometry.ts";
import { makeLagoonSector } from "../src/modules/hunger-games/places/arena/sectors/lagoon/index.ts";
import { lagoonGeometry } from "../src/modules/hunger-games/places/arena/sectors/lagoon/recipes/geometry.ts";
import { makeMountainsSector } from "../src/modules/hunger-games/places/arena/sectors/mountains/index.ts";
import { mountainsGeometry } from "../src/modules/hunger-games/places/arena/sectors/mountains/recipes/geometry.ts";
import { makePondSector } from "../src/modules/hunger-games/places/arena/sectors/pond/index.ts";
import { pondGeometry } from "../src/modules/hunger-games/places/arena/sectors/pond/recipes/geometry.ts";
import { makeRuinsSector } from "../src/modules/hunger-games/places/arena/sectors/ruins/index.ts";
import { ruinsGeometry } from "../src/modules/hunger-games/places/arena/sectors/ruins/recipes/geometry.ts";
import type { BakedMeshData, SectorGeometryArgs } from "../src/modules/hunger-games/places/arena/sectors/recipes/meshes.ts";
import type { Sector, SectorEnv, SectorHour } from "../src/modules/hunger-games/places/arena/sectors/types.ts";
import { ivyTexture } from "../src/stage/kit/nature/ivy.ts";
import { jungleAtlas } from "../src/stage/kit/nature/jungle-atlas.ts";
import { pondAtlas } from "../src/stage/kit/nature/pond-atlas.ts";
import { FLOOR_DEFAULTS } from "../src/stage/kit/surfaces/polished-floor.ts";

// Minimal headless canvas stub so sector textures and atlases run cleanly in Node.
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
afterEach(async () => {
  vi.unstubAllGlobals();
  await assets.load("hunger-games", { hashes: {}, mode: "off" });
});

function baseSectorEnv(
  kind: string,
  sectorId: keyof typeof SECTOR_AXIS,
  neighbours: { readonly cw: string; readonly ccw: string },
): { readonly env: SectorEnv; readonly baseArgs: SectorGeometryArgs } {
  const all = boardHexes(7.5);
  const hexes = sectorHexes(all, sectorId);
  const env: SectorEnv = {
    id: sectorId,
    axis: SECTOR_AXIS[sectorId],
    size: 7.5,
    seed: 7,
    biome: { kind },
    hexes,
    neighbours,
    paving: { ...FLOOR_DEFAULTS, stone: { ...FLOOR_DEFAULTS.stone, size: 64 } },
  };
  const baseArgs: SectorGeometryArgs = {
    size: env.size,
    axis: env.axis,
    seed: env.seed,
    hexes: hexes.map((h) => ({ key: h.key, role: h.role, centre: [h.centre[0], h.centre[1]] as const })),
    neighbours,
    biome: { kind },
  };
  return { env, baseArgs };
}

function pavingArgs(env: SectorEnv): { readonly origin?: readonly [number, number]; readonly tile?: number } {
  return {
    ...(env.paving.origin !== undefined && { origin: [env.paving.origin[0], env.paving.origin[1]] as const }),
    ...(env.paving.tile !== undefined && { tile: env.paving.tile }),
  };
}

function assertPlainAndTypedArrays(value: unknown, path = "result"): void {
  if (value === null || typeof value === "boolean" || typeof value === "string") return;
  if (typeof value === "number") {
    expect(Number.isFinite(value), `${path} must be finite`).toBe(true);
    return;
  }
  if (isTypedArray(value)) return;
  if (Array.isArray(value)) {
    value.forEach((v, i) => assertPlainAndTypedArrays(v, `${path}[${i}]`));
    return;
  }
  expect(typeof value, `${path} must be object`).toBe("object");
  expect(Object.getPrototypeOf(value), `${path} must be a plain object`).toBe(Object.prototype);
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (v !== undefined) assertPlainAndTypedArrays(v, `${path}.${k}`);
  }
}

function digestNumbers(values: Iterable<number>): string {
  const all = Float64Array.from(values);
  return createHash("sha256").update(new Uint8Array(all.buffer)).digest("hex").slice(0, 16);
}

function summarizeScene(root: THREE.Object3D): string[] {
  root.updateMatrixWorld(true);
  const out: string[] = [];
  root.traverse((o) => {
    const isGeom = o instanceof THREE.Mesh || o instanceof THREE.Line || o instanceof THREE.Points;
    if (!isGeom) return;
    const g = o.geometry as THREE.BufferGeometry;
    const h = createHash("sha256");
    for (const name of Object.keys(g.attributes).sort()) {
      const a = g.getAttribute(name);
      h.update(`${name}:${a.count}:${a.itemSize}:${a.normalized}:`);
      const arr = a.array as ArrayBufferView;
      h.update(new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength));
    }
    const idx = g.getIndex();
    h.update(`index:${idx ? idx.count : -1}:`);
    if (idx) {
      const arr = idx.array as ArrayBufferView;
      h.update(new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength));
    }
    const xf = digestNumbers([...o.position.toArray(), ...o.quaternion.toArray(), ...o.scale.toArray()]);
    out.push(`${o.name}|${o.type}|${o.visible ? 1 : 0}|${o.castShadow ? 1 : 0}|${o.receiveShadow ? 1 : 0}|${o.renderOrder}|${xf}|${h.digest("hex").slice(0, 16)}`);
  });
  return out;
}

const DAY_HOUR: SectorHour = {
  sun: { color: "#fff1d8", intensity: 2.6, elevation: 42, azimuth: 135 },
  hemi: { sky: "#b8d0ee", intensity: 0.9 },
  sky: { stars: 0 },
  env: 0.72,
  lamps: 0,
  glint: 1,
};

function sampleBuiltSector(makeSector: (env: SectorEnv) => Sector, env: SectorEnv) {
  const built = makeSector(env);
  const scene = summarizeScene(built.group);
  const heights: number[] = [];
  for (const h of env.hexes) {
    const [cx, cz] = h.centre;
    for (const [dx, dz] of [[0, 0], [3, 0], [-3, 0], [0, 3], [0, -3]] as const) {
      heights.push(built.heightAt(cx + dx, cz + dz));
    }
  }
  built.setTaken(env.hexes[0]!.key, [0, 2]);
  const takenScene = summarizeScene(built.group);
  built.setTime(DAY_HOUR, { toSun: new THREE.Vector3(0.5, 0.7, 0.5).normalize() });
  built.update({ dt: 0.25, t: 2.0 });
  built.dispose();
  return { name: built.name, scene, heights, takenScene };
}

function stubBakeFetch(
  manifests: Map<string, { format: 1; entries: Record<string, EntryHeader> }>,
  files: Map<string, Uint8Array>,
): void {
  vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, "http://localhost");
    const method = (init?.method ?? "GET").toUpperCase();
    if (method === "POST" && url.pathname === "/__bake/file") {
      const name = url.searchParams.get("name") ?? "";
      const raw = init?.body instanceof Uint8Array
        ? new Uint8Array(init.body.buffer, init.body.byteOffset, init.body.byteLength).slice()
        : new Uint8Array(await new Response(init?.body ?? null).arrayBuffer());
      files.set(name, raw);
      return new Response(null, { status: 204 });
    }
    if (method === "POST" && url.pathname === "/__bake/entry") {
      const payload = JSON.parse(String(init?.body ?? "{}")) as { module: string; key: string; header: EntryHeader };
      let manifest = manifests.get(payload.module);
      if (!manifest) {
        manifest = { format: 1, entries: {} };
        manifests.set(payload.module, manifest);
      }
      manifest.entries[payload.key] = payload.header;
      return new Response(null, { status: 204 });
    }
    if (method === "GET" && url.pathname.startsWith("/baked/manifests/")) {
      const mod = url.pathname.slice("/baked/manifests/".length).replace(/\.json$/, "");
      const manifest = manifests.get(mod);
      if (!manifest) return new Response(null, { status: 404 });
      return new Response(JSON.stringify(manifest), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (method === "GET" && url.pathname.startsWith("/baked/files/")) {
      const name = url.pathname.slice("/baked/files/".length);
      const raw = files.get(name);
      if (!raw) return new Response(null, { status: 404 });
      return new Response(raw.slice(), { status: 200, headers: { "content-type": "application/octet-stream" } });
    }
    return new Response(null, { status: 404 });
  });
}

interface SectorRecipeCase {
  readonly kind: string;
  readonly recipeId: string;
  readonly makeSector: (env: SectorEnv) => Sector;
  readonly prepare: () => {
    readonly env: SectorEnv;
    readonly args: unknown;
    readonly run: (args: unknown) => { readonly meshes: readonly BakedMeshData<string>[] } & Record<string, unknown>;
    readonly checkExtra?: (result: Record<string, unknown>) => void;
    readonly cleanup?: () => void;
  };
}

const SECTOR_CASES: readonly SectorRecipeCase[] = [
  {
    kind: "lagoon",
    recipeId: "arena.lagoon-geometry",
    makeSector: makeLagoonSector,
    prepare() {
      const { env, baseArgs } = baseSectorEnv("lagoon", "N", { cw: "mountains", ccw: "pond" });
      return {
        env,
        args: baseArgs,
        run: (args) => lagoonGeometry(args as Parameters<typeof lagoonGeometry>[0]) as unknown as { readonly meshes: readonly BakedMeshData<string>[] } & Record<string, unknown>,
        checkExtra: (result) => {
          expect((result.breaths as unknown[]).length).toBeGreaterThan(0);
        },
      };
    },
  },
  {
    kind: "pond",
    recipeId: "arena.pond-geometry",
    makeSector: makePondSector,
    prepare() {
      const { env, baseArgs } = baseSectorEnv("pond", "NW", { cw: "forest", ccw: "jungle" });
      const atlas = pondAtlas(env.seed);
      return {
        env,
        args: { ...baseArgs, tiles: atlas.tiles, paving: pavingArgs(env) },
        run: (args) => pondGeometry(args as Parameters<typeof pondGeometry>[0]) as unknown as { readonly meshes: readonly BakedMeshData<string>[] } & Record<string, unknown>,
        checkExtra: (result) => {
          const surround = result.surround as { data: Uint8Array; width: number; height: number };
          expect(surround.data).toBeInstanceOf(Uint8Array);
          expect(surround.data.byteLength).toBe(surround.width * surround.height * 4);
        },
        cleanup: () => { atlas.dispose(); },
      };
    },
  },
  {
    kind: "jungle",
    recipeId: "arena.jungle-geometry",
    makeSector: makeJungleSector,
    prepare() {
      const { env, baseArgs } = baseSectorEnv("jungle", "SW", { cw: "pond", ccw: "ruins" });
      const atlas = jungleAtlas(env.seed);
      return {
        env,
        args: { ...baseArgs, tiles: atlas.tiles, paving: pavingArgs(env) },
        run: (args) => jungleGeometry(args as Parameters<typeof jungleGeometry>[0]) as unknown as { readonly meshes: readonly BakedMeshData<string>[] } & Record<string, unknown>,
        checkExtra: (result) => {
          expect((result.heave as unknown[]).length).toBeGreaterThan(0);
        },
        cleanup: () => { atlas.dispose(); },
      };
    },
  },
  {
    kind: "ruins",
    recipeId: "arena.ruins-geometry",
    makeSector: makeRuinsSector,
    prepare() {
      const { env, baseArgs } = baseSectorEnv("ruins", "S", { cw: "jungle", ccw: "lagoon" });
      const sheet = ivyTexture(env.seed + 5);
      return {
        env,
        args: { ...baseArgs, ivyTiles: sheet.tiles },
        run: (args) => ruinsGeometry(args as Parameters<typeof ruinsGeometry>[0]) as unknown as { readonly meshes: readonly BakedMeshData<string>[] } & Record<string, unknown>,
        checkExtra: (result) => {
          const fp = result.innerFootprint as { flagged: Uint8Array; dusty: Float32Array; w: number; h: number };
          expect(fp.flagged).toBeInstanceOf(Uint8Array);
          expect(fp.dusty).toBeInstanceOf(Float32Array);
          expect(fp.flagged.length).toBe(fp.w * fp.h);
          expect(fp.dusty.length).toBe(fp.w * fp.h);
        },
        cleanup: () => { sheet.dispose(); },
      };
    },
  },
  {
    kind: "mountains",
    recipeId: "arena.mountains-geometry",
    makeSector: makeMountainsSector,
    prepare() {
      const { env, baseArgs } = baseSectorEnv("mountains", "NE", { cw: "lagoon", ccw: "forest" });
      return {
        env,
        args: baseArgs,
        run: (args) => mountainsGeometry(args as Parameters<typeof mountainsGeometry>[0]) as unknown as { readonly meshes: readonly BakedMeshData<string>[] } & Record<string, unknown>,
      };
    },
  },
  {
    kind: "forest",
    recipeId: "arena.forest-geometry",
    makeSector: makeForestSector,
    prepare() {
      const { env, baseArgs } = baseSectorEnv("forest", "N", { cw: "mountains", ccw: "pond" });
      return {
        env,
        args: { ...baseArgs, paving: pavingArgs(env) },
        run: (args) => forestGeometry(args as Parameters<typeof forestGeometry>[0]) as unknown as { readonly meshes: readonly BakedMeshData<string>[] } & Record<string, unknown>,
        checkExtra: (result) => {
          expect((result.pineRoots as unknown[]).length).toBeGreaterThan(0);
        },
      };
    },
  },
];

for (const spec of SECTOR_CASES) {
  describe(`${spec.recipeId} recipe`, () => {
    it("returns plain data and typed arrays only, is deterministic byte-for-byte, and never mutates its arguments", () => {
      const prepared = spec.prepare();
      try {
        const before = JSON.stringify(prepared.args);

        const first = prepared.run(prepared.args);
        expect(JSON.stringify(prepared.args)).toBe(before);
        assertPlainAndTypedArrays(first);
        expect(first.meshes.length).toBeGreaterThan(0);
        prepared.checkExtra?.(first);

        const second = prepared.run(prepared.args);
        expect(JSON.stringify(prepared.args)).toBe(before);

        const d1 = describeResult(first);
        const d2 = describeResult(second);
        expect("why" in d1).toBe(false);
        expect("why" in d2).toBe(false);
        if (!("why" in d1) && !("why" in d2)) {
          expect(d1.data).toEqual(d2.data);
          expect(d1.bin).not.toBeNull();
          expect(d2.bin).not.toBeNull();
          expect(d1.bin!.byteLength).toBe(d2.bin!.byteLength);
          expect(Buffer.compare(d1.bin!, d2.bin!)).toBe(0);
        }
      } finally {
        prepared.cleanup?.();
      }
    }, 60_000);

    it(`produces the exact same ${spec.kind} scene when loaded through the asset store as when built directly`, async () => {
      const prepared = spec.prepare();
      try {
        const direct = sampleBuiltSector(spec.makeSector, prepared.env);

        const manifests = new Map<string, { format: 1; entries: Record<string, EntryHeader> }>();
        const files = new Map<string, Uint8Array>();
        stubBakeFetch(manifests, files);

        const hashes = { [spec.recipeId]: "deadbeef1234" };
        // 1. Record only this sector's geometry entry (texture/atlas recipes aren't in `hashes`).
        await assets.load("hunger-games", { hashes, mode: "use", record: true });
        sampleBuiltSector(spec.makeSector, prepared.env);
        await assets.settled();

        const manifest = manifests.get("hunger-games");
        expect(manifest).toBeDefined();
        expect(Object.keys(manifest!.entries)).toHaveLength(1);

        // 2. Reload from the store and build the sector from the loaded .bin buffer.
        await assets.load("hunger-games", { hashes, mode: "use" });
        expect(assets.report().read).toBe(1);
        const fromStore = sampleBuiltSector(spec.makeSector, prepared.env);
        expect(assets.report().used).toBe(1);

        expect(fromStore).toEqual(direct);
      } finally {
        prepared.cleanup?.();
      }
    }, 90_000);
  });
}
