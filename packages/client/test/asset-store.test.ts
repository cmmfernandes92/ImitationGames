import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inflateSync } from "node:zlib";
import * as THREE from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { encodePng } from "../build/png.ts";
import { recipeHashes } from "../build/recipe-hashes.ts";
import { collectArrayRefs, describe as describeResult, type EntryHeader } from "../src/assets/codec.ts";
import { assertPlain, stable } from "../src/assets/plain.ts";
import { createAssetStore } from "../src/assets/store.ts";

describe("plain arguments", () => {
  it("are keyed the same whatever order their keys were written in", () => {
    expect(stable({ b: 1, a: [1, { d: "x", c: true }] })).toBe(stable({ a: [1, { c: true, d: "x" }], b: 1 }));
    expect(stable({ a: 1, b: undefined })).toBe(stable({ a: 1 }));
  });

  it("refuse what a key can't tell apart", () => {
    expect(() => assertPlain({ seed: 1, tint: [1, 2, 3], grain: "h" })).not.toThrow();
    expect(() => assertPlain({ mix: () => 1 })).toThrow(/args.mix/);
    expect(() => assertPlain({ seed: Number.NaN })).toThrow(/finite/);
    expect(() => assertPlain({ at: new Float32Array(2) })).toThrow(/plain data/);
    expect(() => assertPlain({ r: new (class Stream {})() })).toThrow(/plain data/);
  });
});

describe("recipe hashes", () => {
  function fixture(): string {
    const dir = mkdtempSync(join(tmpdir(), "ig-recipes-"));
    mkdirSync(join(dir, "src/kit/recipes"), { recursive: true });
    mkdirSync(join(dir, "src/assets"), { recursive: true });
    writeFileSync(join(dir, "package.json"), JSON.stringify({ dependencies: { three: "0.184.0" } }));
    writeFileSync(join(dir, "src/assets/recipe.ts"), "export const defineRecipe = (id, make) => make;\n");
    writeFileSync(join(dir, "src/kit/rng.ts"), "export const rng = () => () => 0.5;\n");
    writeFileSync(join(dir, "src/kit/recipes/paint.ts"), 'import { defineRecipe } from "../../assets/recipe.ts";\nimport { rng } from "../rng.ts";\nexport const paint = defineRecipe("kit/paint", () => rng());\n');
    writeFileSync(join(dir, "src/kit/recipes/other.ts"), 'import { defineRecipe } from "../../assets/recipe.ts";\nexport const other = defineRecipe("kit/other", () => 1);\n');
    return dir;
  }

  it("change with the recipe's file or anything it imports, and only then", () => {
    const dir = fixture();
    const before = recipeHashes(dir);
    expect(Object.keys(before).sort()).toEqual(["kit/other", "kit/paint"]);
    writeFileSync(join(dir, "src/assets/recipe.ts"), "export const defineRecipe = (id, make) => make; // the store's own code\n");
    expect(recipeHashes(dir)).toEqual(before);
    writeFileSync(join(dir, "src/kit/rng.ts"), "export const rng = () => () => 0.25;\n");
    const after = recipeHashes(dir);
    expect(after["kit/paint"]).not.toBe(before["kit/paint"]);
    expect(after["kit/other"]).toBe(before["kit/other"]);
  });

  it("are found for the client's own recipes, one hash each", () => {
    const hashes = recipeHashes(join(import.meta.dirname, ".."));
    expect(Object.keys(hashes)).toEqual(expect.arrayContaining(["kit/weathered-stone", "kit/hewn-stone", "kit/cobbled-stone", "kit/hammered", "kit/weave", "kit/needles", "kit/moon-surface", "arena.lagoon-geometry"]));
    for (const hash of Object.values(hashes)) expect(hash).toMatch(/^[0-9a-f]{12}$/);
  });
});

describe("typed arrays in the asset store", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function stubStoreFetch(
    manifests: Map<string, { format: 1; entries: Record<string, EntryHeader> }>,
    files: Map<string, Uint8Array>,
  ): void {
    const mockFetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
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
    };
    vi.stubGlobal("fetch", mockFetch);
  }

  it("round-trips nested typed arrays of several types with 8-byte alignment and zero-copy views", async () => {
    const manifests = new Map<string, { format: 1; entries: Record<string, EntryHeader> }>();
    const files = new Map<string, Uint8Array>();
    stubStoreFetch(manifests, files);

    const make = (args: { readonly seed: number }) => {
      const slicedSource = new Float32Array([99, args.seed + 0.5, -2.25, 3.75, 42]);
      return {
        label: `mesh-${args.seed}`,
        meta: { ok: true, empty: null },
        items: [
          {
            pos: slicedSource.subarray(1, 4),
            idx: new Uint32Array([0, 1, 2, 2, 1, 0]),
            small: new Uint16Array([7, 8, 9]),
            signed: new Int16Array([-5, 0, 12]),
            bytes: new Uint8Array([1, 2, 255]),
            doubles: new Float64Array([Math.PI, -Math.E]),
            nothing: new Float32Array(0),
          },
        ],
      };
    };

    const hashes = { "test.arrays": "abc123def456" };
    const writer = createAssetStore();
    writer.register("test.arrays", make as (args: never) => unknown);
    await writer.load("test-mod", { hashes, mode: "use", record: true });
    const original = writer.take("test.arrays", { seed: 3 }, make);
    await writer.settled();

    const manifest = manifests.get("test-mod");
    expect(manifest).toBeDefined();
    const entries = Object.values(manifest!.entries);
    expect(entries).toHaveLength(1);
    const header = entries[0]!;
    expect(header.arrays).toMatch(/^test-arrays-[0-9a-f]{8}\.bin$/);
    expect(files.has(header.arrays!)).toBe(true);

    const refs = collectArrayRefs(header.data);
    expect("why" in refs).toBe(false);
    if (!("why" in refs)) {
      expect(refs.refs).toHaveLength(7);
      for (const { ref } of refs.refs) expect(ref.offset % 8).toBe(0);
    }

    const reader = createAssetStore();
    reader.register("test.arrays", make as (args: never) => unknown);
    await reader.load("test-mod", { hashes, mode: "use" });
    expect(reader.report().read).toBe(1);
    const loaded = reader.take("test.arrays", { seed: 3 }, make);
    expect(reader.report().used).toBe(1);
    expect(reader.report().made).toBe(0);

    expect(loaded.label).toBe(original.label);
    expect(loaded.meta).toEqual(original.meta);
    const origItem = original.items[0]!;
    const loadItem = loaded.items[0]!;
    const pairs = [
      [origItem.pos, loadItem.pos],
      [origItem.idx, loadItem.idx],
      [origItem.small, loadItem.small],
      [origItem.signed, loadItem.signed],
      [origItem.bytes, loadItem.bytes],
      [origItem.doubles, loadItem.doubles],
      [origItem.nothing, loadItem.nothing],
    ] as const;

    const sharedBuffer = loadItem.pos.buffer;
    for (const [want, got] of pairs) {
      expect(got.constructor).toBe(want.constructor);
      expect(got.length).toBe(want.length);
      expect(got.byteOffset % 8).toBe(0);
      expect(got.buffer).toBe(sharedBuffer);
      expect(new Uint8Array(got.buffer, got.byteOffset, got.byteLength)).toEqual(
        new Uint8Array(want.buffer, want.byteOffset, want.byteLength),
      );
    }

    // release() drops the store's reference once used; existing views stay intact and a new take() makes anew
    reader.release();
    expect(loadItem.pos[0]).toBe(3.5);
    reader.take("test.arrays", { seed: 3 }, make);
    expect(reader.report().made).toBe(1);
  });

  it("treats a short .bin file as stale", async () => {
    const manifests = new Map<string, { format: 1; entries: Record<string, EntryHeader> }>();
    const files = new Map<string, Uint8Array>();
    stubStoreFetch(manifests, files);

    const make = () => ({ data: new Float32Array([1, 2, 3, 4]) });
    const hashes = { "test.short": "111111111111" };
    const writer = createAssetStore();
    writer.register("test.short", make as (args: never) => unknown);
    await writer.load("short-mod", { hashes, mode: "use", record: true });
    writer.take("test.short", undefined, make);
    await writer.settled();

    const header = Object.values(manifests.get("short-mod")!.entries)[0]!;
    const bin = files.get(header.arrays!)!;
    files.set(header.arrays!, bin.subarray(0, bin.byteLength - 1));

    const reader = createAssetStore();
    reader.register("test.short", make as (args: never) => unknown);
    await reader.load("short-mod", { hashes, mode: "use" });
    expect(reader.report().read).toBe(0);
    expect(reader.report().stale).toBe(1);
    reader.take("test.short", undefined, make);
    expect(reader.report().made).toBe(1);
  });

  it("keeps today's header format exactly for texture-only entries", async () => {
    const manifests = new Map<string, { format: 1; entries: Record<string, EntryHeader> }>();
    const files = new Map<string, Uint8Array>();
    stubStoreFetch(manifests, files);

    const make = () => {
      const tex = new THREE.DataTexture(new Uint8Array(2 * 2 * 4), 2, 2, THREE.RGBAFormat);
      tex.flipY = false;
      return { map: tex, note: "plain" };
    };
    const described = describeResult(make());
    expect("why" in described).toBe(false);
    if (!("why" in described)) {
      expect(described.bin).toBeNull();
      expect(described.arrays).toEqual([]);
      for (const t of Object.values(described.textures)) t.dispose();
    }

    const hashes = { "test.tex": "222222222222" };
    const writer = createAssetStore();
    writer.register("test.tex", make as (args: never) => unknown);
    await writer.load("tex-mod", { hashes, mode: "use", record: true });
    const built = writer.take("test.tex", undefined, make);
    await writer.settled();
    built.map.dispose();

    const header = Object.values(manifests.get("tex-mod")!.entries)[0]!;
    expect(Object.keys(header).sort()).toEqual(["data", "hash", "recipe", "shape", "textures"]);
    expect("arrays" in header).toBe(false);
  });

  it("reports a changed byte from check()", async () => {
    const manifests = new Map<string, { format: 1; entries: Record<string, EntryHeader> }>();
    const files = new Map<string, Uint8Array>();
    stubStoreFetch(manifests, files);

    const make = () => ({ vertices: new Float32Array([1, 2, 3]), indices: new Uint16Array([0, 1, 2]) });
    const hashes = { "test.check": "333333333333" };
    const writer = createAssetStore();
    writer.register("test.check", make as (args: never) => unknown);
    await writer.load("check-mod", { hashes, mode: "use", record: true });
    writer.take("test.check", undefined, make);
    await writer.settled();

    const checkerOk = createAssetStore();
    checkerOk.register("test.check", make as (args: never) => unknown);
    await checkerOk.load("check-mod", { hashes, mode: "check" });
    expect(checkerOk.check()).toEqual({ checked: 2, differ: [] });

    // Flip one byte in the stored .bin file
    const header = Object.values(manifests.get("check-mod")!.entries)[0]!;
    const bin = files.get(header.arrays!)!.slice();
    bin[0] = (bin[0] ?? 0) ^ 0xff;
    files.set(header.arrays!, bin);

    const checkerBad = createAssetStore();
    checkerBad.register("test.check", make as (args: never) => unknown);
    await checkerBad.load("check-mod", { hashes, mode: "check" });
    const result = checkerBad.check();
    expect(result.checked).toBe(2);
    expect(result.differ).toHaveLength(1);
    expect(result.differ[0]!.field).toBe("vertices");
    expect(result.differ[0]!.bad).toBe(1);
  });
});

describe("the PNG writer", () => {
  it("keeps every byte, under clear pixels too", () => {
    const width = 5, height = 3;
    const rgba = Uint8Array.from({ length: width * height * 4 }, (_, i) => (i * 37 + (i >> 2) * 11) & 255);
    const png = encodePng(width, height, rgba);
    expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    // undo the rows' filters, as a decoder does
    const at = png.indexOf("IDAT") - 4;
    const raw = inflateSync(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)));
    const row = width * 4, out = new Uint8Array(rgba.length);
    for (let y = 0; y < height; y++) {
      const filter = raw[y * (row + 1)];
      for (let i = 0; i < row; i++) {
        const x = raw[y * (row + 1) + 1 + i] as number;
        const a = i >= 4 ? (out[y * row + i - 4] as number) : 0, b = y ? (out[(y - 1) * row + i] as number) : 0, c = y && i >= 4 ? (out[(y - 1) * row + i - 4] as number) : 0;
        const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
        const pred = filter === 0 ? 0 : filter === 1 ? a : filter === 2 ? b : filter === 3 ? (a + b) >> 1 : pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
        out[y * row + i] = (x + pred) & 255;
      }
    }
    expect([...out]).toEqual([...rgba]);
  });
});
