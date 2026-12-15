import { createHash, type Hash } from "node:crypto";
import { existsSync } from "node:fs";
import { join } from "node:path";
import * as THREE from "three";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { recipeHashes } from "../build/recipe-hashes.ts";
import { describe as describeAsset } from "../src/assets/codec.ts";
import { sprayTexture } from "../src/stage/kit/nature/conifer.ts";
import { frondTexture } from "../src/stage/kit/nature/fern.ts";
import { ivyTexture as ivyWrapper } from "../src/stage/kit/nature/ivy.ts";
import { jungleAtlas as jungleWrapper, leafGloss } from "../src/stage/kit/nature/jungle-atlas.ts";
import { litterTexture } from "../src/stage/kit/nature/litter.ts";
import { boughTexture } from "../src/stage/kit/nature/pine.ts";
import { leafSheen, pondAtlas as pondWrapper } from "../src/stage/kit/nature/pond-atlas.ts";
import { ivyTexture } from "../src/stage/kit/recipes/ivy.ts";
import { jungleAtlas } from "../src/stage/kit/recipes/jungle-atlas.ts";
import { pondAtlas } from "../src/stage/kit/recipes/pond-atlas.ts";

/**
 * The nature kit's foliage atlases, ivy sheet, and load-time leaf canvases, checked against the sandbox on a
 * recording 2D canvas. Every draw call, canvas state change, pixel readout, DataTexture byte, and tile UV rect
 * feeds into one hash; golden hashes keep the check running when `references/` is absent.
 */

vi.mock("../../../references/wereolf/js/baked.js", () => ({ baked: (_name: string, make: unknown) => make }));
const SANDBOX = join(import.meta.dirname, "../../../references/wereolf/js/");
const hasSandbox = existsSync(SANDBOX);

// ---------- recording 2D canvas (including getImageData for atlas composition) ----------

let tape: { hash: Hash; next: number } = { hash: createHash("sha256"), next: 0 };
interface Tagged { readonly tag: string }
const word = (v: unknown): string =>
  typeof v === "object" && v !== null && "tag" in v ? `#${(v as Tagged).tag}` : Object.is(v, -0) ? "-0" : String(v);
const note = (...parts: unknown[]): void => void tape.hash.update(`${parts.map(word).join(" ")}\n`);

class Gradient implements Tagged {
  readonly tag = `g${tape.next++}`;
  constructor(kind: string, args: readonly unknown[]) { note(this.tag, kind, ...args); }
  addColorStop(at: number, color: string): void { note(this.tag, "stop", at, color); }
}

class Canvas implements Tagged {
  readonly tag = `c${tape.next++}`;
  readonly id = tape.next;
  private size = [0, 0];
  private context: CanvasRenderingContext2D | null = null;
  get width(): number { return this.size[0] as number; }
  set width(v: number) { this.size[0] = v; note(this.tag, "width", v); }
  get height(): number { return this.size[1] as number; }
  set height(v: number) { this.size[1] = v; note(this.tag, "height", v); }
  getContext(): CanvasRenderingContext2D { return (this.context ??= recorder(this)); }
}

function recorder(canvas: Canvas): CanvasRenderingContext2D {
  const set: Record<string, unknown> = {};
  let reads = 0;
  const own: Record<string, (...args: never[]) => unknown> = {
    createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    getImageData: (x: number, y: number, w: number, h: number) => {
      note(canvas.tag, "getImageData", x, y, w, h);
      const data = new Uint8ClampedArray(w * h * 4);
      // Seed a few deterministic non-zero sample pixels so compositing and row-flipping are exercised without costing time.
      const k = ++reads + canvas.id * 7;
      for (let i = 0; i < data.length; i += 257 * 4) {
        data[i] = (k * 37 + i) & 255;
        data[i + 1] = (k * 73 + x) & 255;
        data[i + 2] = (k * 109 + y) & 255;
        data[i + 3] = (k * 53 + (i >> 2)) & 255;
      }
      return { width: w, height: h, data };
    },
    createRadialGradient: (...args: number[]) => new Gradient("radial", args),
    createLinearGradient: (...args: number[]) => new Gradient("linear", args),
    putImageData: (image: ImageData, x: number, y: number) => { note(canvas.tag, "put", x, y, image.width, image.height); tape.hash.update(image.data); },
  };
  const target = {};
  return new Proxy(target, {
    get: (_, name: string) => own[name] ?? (name in set ? set[name] : (...args: unknown[]) => note(canvas.tag, name, ...args)),
    set: (_, name: string, value: unknown) => { set[name] = value; note(canvas.tag, "set", name, value); return true; },
  }) as unknown as CanvasRenderingContext2D;
}

function noteTexture(field: string, t: THREE.Texture): void {
  const img = t.image as { tag?: string; width?: number; height?: number; data?: Uint8Array };
  note("texture", field, img.tag ?? `${img.width}x${img.height}`, t.name, t.anisotropy, t.colorSpace, t.wrapS, t.wrapT, t.repeat.x, t.repeat.y, t.flipY, t.magFilter, t.minFilter, t.generateMipmaps);
  if (img.data) tape.hash.update(img.data);
}

/** Runs a painter on the recording canvas and hashes every call, pixel buffer, texture setting, and tile UV rect. */
function record(paint: () => unknown): string {
  tape = { hash: createHash("sha256"), next: 0 };
  const result = paint();
  if (result instanceof THREE.Texture) {
    noteTexture("", result);
  } else if (result && typeof result === "object") {
    for (const [field, value] of Object.entries(result).sort(([a], [b]) => a.localeCompare(b))) {
      if (typeof value === "function") continue; // sandbox returns dispose(), recipes do not
      if (value instanceof THREE.Texture) noteTexture(field, value);
      else note("data", field, JSON.stringify(value));
    }
  }
  return tape.hash.digest("hex").slice(0, 16);
}

const fakeDocument = { createElement: (tag: string) => (tag === "canvas" ? new Canvas() : null) };
const scope = globalThis as unknown as { document?: typeof fakeDocument };
beforeAll(() => { scope.document = fakeDocument; });
afterAll(() => { delete scope.document; });

// ---------- cases ----------

interface Case {
  readonly name: string;
  readonly client: () => unknown;
  readonly file: string;
  readonly from: string;
  readonly seed: number;
  readonly golden: string;
  /** The same recording made on Linux, where it differs (seen 15 Dec 2026 with Node 24 and 26 alike; the side-by-side run passes there). */
  readonly goldenLinux?: string;
}

const CASES: readonly Case[] = [
  { name: "jungle atlas (seed 1)", client: () => jungleAtlas({ seed: 1 }), file: "hex/props/jungle-atlas.js", from: "jungleAtlas", seed: 1, golden: "76279a7ef33be024", goldenLinux: "1f36a442725a3582" },
  { name: "jungle atlas (seed 7)", client: () => jungleAtlas({ seed: 7 }), file: "hex/props/jungle-atlas.js", from: "jungleAtlas", seed: 7, golden: "f96851c5416688c7", goldenLinux: "f6d9e64b96ca9fa4" },
  { name: "pond atlas (seed 1)", client: () => pondAtlas({ seed: 1 }), file: "hex/props/pond-atlas.js", from: "pondAtlas", seed: 1, golden: "7499f9b6c16bb19b" },
  { name: "pond atlas (seed 5)", client: () => pondAtlas({ seed: 5 }), file: "hex/props/pond-atlas.js", from: "pondAtlas", seed: 5, golden: "e8aafa4a0e69a37e" },
  { name: "ivy sheet (seed 1)", client: () => ivyTexture({ seed: 1 }), file: "hex/props/ivy.js", from: "ivyTexture", seed: 1, golden: "ecad08f85947d8b5" },
  { name: "ivy sheet (seed 6)", client: () => ivyTexture({ seed: 6 }), file: "hex/props/ivy.js", from: "ivyTexture", seed: 6, golden: "0a1ec8e1a7613ade" },
  { name: "fern frond (seed 3)", client: () => frondTexture(3), file: "hex/props/fern.js", from: "frondTexture", seed: 3, golden: "24fd341508d1d57d" },
  { name: "pine bough (seed 4)", client: () => boughTexture(4), file: "hex/props/pine.js", from: "boughTexture", seed: 4, golden: "e62b068675fdc370" },
  { name: "conifer spray (seed 2)", client: () => sprayTexture(2), file: "hex/props/conifer.js", from: "sprayTexture", seed: 2, golden: "e1ec747ba7dc6421" },
  { name: "pine litter (seed 5)", client: () => litterTexture(5), file: "hex/props/litter.js", from: "litterTexture", seed: 5, golden: "027392f0d905cc42" },
];

describe("the nature kit's foliage recipes and leaf canvases, against the sandbox", () => {
  describe.skipIf(!hasSandbox)("run side by side", () => {
    it.each(CASES)("$name", async ({ client, file, from, seed }) => {
      const mod = (await import(/* @vite-ignore */ join(SANDBOX, file))) as Record<string, (s: number) => unknown>;
      const original = mod[from] as (s: number) => unknown;
      expect(record(client)).toBe(record(() => original(seed)));
    });
  });

  it.each(CASES)("$name matches the sandbox's golden hash", ({ client, golden, goldenLinux }) => {
    expect(record(client)).toBe(process.platform === "linux" ? (goldenLinux ?? golden) : golden);
  });

  it("bake recipes return only textures and plain data (no functions), and wrappers rebuild dispose()", () => {
    tape = { hash: createHash("sha256"), next: 0 };
    for (const res of [jungleAtlas({ seed: 1 }), pondAtlas({ seed: 1 }), ivyTexture({ seed: 1 })]) {
      const desc = describeAsset(res);
      expect("why" in desc).toBe(false);
    }
    const ja = jungleWrapper(1), pa = pondWrapper(1), iv = ivyWrapper(1);
    expect(typeof ja.dispose).toBe("function");
    expect(typeof pa.dispose).toBe("function");
    expect(typeof iv.dispose).toBe("function");
    expect(leafGloss).toBe(0.58);
    expect(leafSheen).toBe(0.78);
    ja.dispose(); pa.dispose(); iv.dispose();
  });

  it("build freshness hash scanner discovers kit/jungle-atlas, kit/pond-atlas and kit/ivy", () => {
    const hashes = recipeHashes(join(import.meta.dirname, ".."));
    expect(Object.keys(hashes)).toEqual(expect.arrayContaining(["kit/jungle-atlas", "kit/pond-atlas", "kit/ivy"]));
  });
});
