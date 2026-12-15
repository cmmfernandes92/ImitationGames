import { createHash, type Hash } from "node:crypto";
import { existsSync } from "node:fs";
import { join } from "node:path";
import * as THREE from "three";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { chiselledStone } from "../src/stage/kit/recipes/chiselled-stone.ts";
import { patinaBronze, veinedMarble } from "../src/stage/kit/recipes/crackled.ts";
import { crazedMarble } from "../src/stage/kit/recipes/crazed-marble.ts";
import { crumpledFoil } from "../src/stage/kit/recipes/crumpled-foil.ts";
import { honedStone } from "../src/stage/kit/recipes/honed-stone.ts";
import { cobbledStone, hammered, hewnStone, weatheredStone } from "../src/stage/kit/recipes/stone.ts";

/**
 * The kit's canvas recipes, against the sandbox's painters they were ported from. Node has no canvas, so both are
 * run on a recording one: every call and setting, in order, and every pixel put, go into one hash. The same hash
 * means the same picture on the same browser. The golden hashes were taken from the sandbox, so the port stays
 * checked once it is gone (the recorder's format is part of them).
 */

// the sandbox's baked() keeps painted results as files in a browser: here it only paints
vi.mock("../../../references/wereolf/js/baked.js", () => ({ baked: (_name: string, make: unknown) => make }));
const SANDBOX = join(import.meta.dirname, "../../../references/wereolf/js/");
const hasSandbox = existsSync(SANDBOX);

// ---------- the recording canvas ----------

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
  private size = [0, 0];
  private context: CanvasRenderingContext2D | null = null;
  get width(): number { return this.size[0] as number; }
  set width(v: number) { this.size[0] = v; note(this.tag, "width", v); }
  get height(): number { return this.size[1] as number; }
  set height(v: number) { this.size[1] = v; note(this.tag, "height", v); }
  getContext(): CanvasRenderingContext2D { return (this.context ??= recorder(this)); }
}

/** A 2D context that writes everything done to it on the tape. */
function recorder(canvas: Canvas): CanvasRenderingContext2D {
  const set: Record<string, unknown> = {};
  const own: Record<string, (...args: never[]) => unknown> = {
    createImageData: (w: number, h: number) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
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

/** Runs a painter on the recording canvas: the hash of all it did, and of the textures it gave back. */
function record(paint: () => unknown): string {
  tape = { hash: createHash("sha256"), next: 0 };
  const result = paint();
  const textures = result instanceof THREE.Texture ? { "": result } : (result as Record<string, THREE.Texture>);
  for (const [field, t] of Object.entries(textures).sort(([a], [b]) => a.localeCompare(b))) {
    note("texture", field, t.image as Tagged, t.anisotropy, t.colorSpace, t.wrapS, t.wrapT, t.repeat.x, t.repeat.y, t.flipY, t.magFilter, t.minFilter, t.generateMipmaps);
  }
  return tape.hash.digest("hex").slice(0, 16);
}

const fakeDocument = { createElement: (tag: string) => (tag === "canvas" ? new Canvas() : null) };
const scope = globalThis as unknown as { document?: typeof fakeDocument };
beforeAll(() => { scope.document = fakeDocument; });
afterAll(() => { delete scope.document; });

// ---------- the cases ----------

type Paint = (args: never) => unknown;
/** Each case: the client's recipe, the sandbox file and export it was ported from, the arguments, and the sandbox's hash. */
const CASES: { name: string; client: Paint; file: string; from: string; args: object; golden: string }[] = [
  { name: "honed stone", client: honedStone, file: "textures.js", from: "honedStone", args: { size: 128, seed: 3 }, golden: "99c281a1243bd12c" },
  { name: "honed stone, veined", client: honedStone, file: "textures.js", from: "honedStone", args: { size: 128, seed: 5, tint: [200, 190, 180], vein: [40, 30, 20], veinMix: 0.6, mottle: 0.8, speckle: 0.5, veins: 2, relief: 1.4 }, golden: "b56c642323299497" },
  { name: "patina bronze", client: patinaBronze, file: "textures.js", from: "patinaBronze", args: { size: 64, seed: 2 }, golden: "6415a4e4f68d9521" },
  { name: "patina bronze, tuned", client: patinaBronze, file: "textures.js", from: "patinaBronze", args: { size: 64, seed: 4, crackle: 0.5, figure: [5, 13], line: [0.05, 0.08], run: 0.4, rough: [0.6, 0.2], metal: [0.5, 0.9] }, golden: "fd807167fcece06a" },
  { name: "veined marble", client: veinedMarble, file: "textures.js", from: "veinedMarble", args: { size: 64, seed: 3 }, golden: "7ace8ab971b5b309" },
  { name: "veined marble, leaf", client: veinedMarble, file: "textures.js", from: "veinedMarble", args: { size: 64, seed: 6, leaf: true, vein: [220, 170, 60], run: 0.1, fine: 0.5 }, golden: "71faf3281b366472" },
  { name: "crazed marble", client: crazedMarble, file: "textures.js", from: "crazedMarble", args: { size: 64, seed: 2 }, golden: "33bd7ea004de86a8" },
  { name: "crazed marble, tuned", client: crazedMarble, file: "textures.js", from: "crazedMarble", args: { size: 64, seed: 5, cracks: 3, runs: 0.8, jag: 1.4, craze: 0.6, figure: [6, 15] }, golden: "c9737f05a6153c63" },
  { name: "crumpled foil", client: crumpledFoil, file: "textures.js", from: "crumpledFoil", args: { size: 64, seed: 2, relief: 1.3 }, golden: "63a0a0d610651c22" },
  { name: "chiselled stone", client: chiselledStone, file: "chiselled.js", from: "chiselledStone", args: { size: 256 }, golden: "318807480d0a7e1b" },
  { name: "chiselled stone, tuned", client: chiselledStone, file: "chiselled.js", from: "chiselledStone", args: { size: 128, seed: 3, tint: [90, 88, 85], marks: 2, cut: 0.7, streaks: 0, contrast: 1.2 }, golden: "2795f09ba043b8a2" },
  // the stones ported earlier, checked for drift
  { name: "hewn stone", client: hewnStone, file: "textures.js", from: "hewnStone", args: { size: 128, seed: 3, rows: 5 }, golden: "bbe62612ec51e1cc" },
  { name: "hewn stone, one face", client: hewnStone, file: "textures.js", from: "hewnStone", args: { size: 128, seed: 4, joints: false, grain: 0.4, streaks: 30, pits: 40, gloss: true }, golden: "6cc3d1d4c27685fc" },
  { name: "hammered", client: hammered, file: "textures.js", from: "hammered", args: { size: 64 }, golden: "2e7311dcf49c3d7b" },
  { name: "weathered stone", client: weatheredStone, file: "textures.js", from: "weatheredStone", args: { size: 64, seed: 5, grain: "v", contrast: 1.2, pits: 0.7 }, golden: "d2c122508c642a3e" },
  { name: "weathered stone, across", client: weatheredStone, file: "textures.js", from: "weatheredStone", args: { size: 64, seed: 8, grain: "h", dust: 1.3 }, golden: "8c91b0eb7bca1dd4" },
  { name: "cobbled stone", client: cobbledStone, file: "textures.js", from: "cobbledStone", args: { size: 64, seed: 7, cells: 8 }, golden: "fe7f0a851bffdb03" },
];

describe("the kit's canvas recipes, against the sandbox's painters", () => {
  describe.skipIf(!hasSandbox)("run side by side", () => {
    it.each(CASES)("$name", async ({ client, file, from, args }) => {
      const module = (await import(/* @vite-ignore */ join(SANDBOX, file))) as Record<string, Paint>;
      const original = module[from] as Paint;
      expect(record(() => client(args as never))).toBe(record(() => original(args as never)));
    });
  });

  it.each(CASES)("$name matches the sandbox's hash", ({ client, args, golden }) => {
    expect(record(() => client(args as never))).toBe(golden);
  });
});
