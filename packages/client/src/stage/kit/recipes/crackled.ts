import type * as THREE from "three";
import { defineRecipe } from "../../../assets/recipe.ts";
import { at, finish, surface, type Rgb } from "./canvas.ts";
import { tileNoise } from "./tile-noise.ts";

/**
 * A crackled surface's maps: colour; `orm` (green roughness, blue metalness: give it to both roughnessMap and
 * metalnessMap, with the material's own roughness and metalness at 1); and height, for bump.
 */
export interface CrackledMaps { readonly map: THREE.CanvasTexture; readonly orm: THREE.CanvasTexture; readonly bump: THREE.CanvasTexture }

/** Patinated bronze's options. Colours sRGB 0…255. */
export interface PatinaOptions {
  readonly size?: number; readonly seed?: number;
  /** The patina. */
  readonly tint?: Rgb;
  /** The bright metal showing through it. */
  readonly gold?: Rgb;
  /** How much gold (0: none). */
  readonly crackle?: number;
  /** [large, small]: how many cells of crazing across a tile (fewer: longer veins). */
  readonly figure?: readonly [number, number];
  /** How strongly the ground's tone varies. */
  readonly cloud?: number;
  /** How much gold shows as flakes, beside the veins. */
  readonly flakes?: number;
  /** [the ground's, the gold's] roughness. */
  readonly rough?: readonly [number, number];
  /** [the ground's, the gold's] metalness. */
  readonly metal?: readonly [number, number];
  /** How deep a vein is cut into the height. */
  readonly cut?: number;
  /** How much of the large veining shows outside the patches where the veins gather (0: broken; 1: an unbroken net). */
  readonly run?: number;
  /** How strong the small veining is inside those patches. */
  readonly fine?: number;
  /** [large, small]: how wide a vein is, as a share of its cell. */
  readonly line?: readonly [number, number];
}

/** Veined marble's options. Colours sRGB 0…255. `run`, `fine`, `line` left out are as the bronze has them. */
export interface MarbleOptions {
  readonly size?: number; readonly seed?: number; readonly tint?: Rgb;
  /** The veins' colour. */
  readonly vein?: Rgb;
  /** How much of them. */
  readonly veins?: number;
  readonly figure?: readonly [number, number];
  readonly cloud?: number;
  /** True: the veins are metal (gold leaf); false: stone of another colour. */
  readonly leaf?: boolean;
  readonly run?: number; readonly fine?: number; readonly line?: readonly [number, number];
}

/** What patinated bronze and veined marble share: a clouded ground with a second colour showing in a crazing of veins. */
function crackled({ size = 512, seed = 1, tint = [64, 45, 26], gold = [220, 162, 68], crackle = 1, figure = [11, 29], cloud = 1, flakes = 0.35, rough = [0.54, 0.28], metal = [0.62, 1], cut = 0.3, run = 0.22, fine = 0.8, line = [0.038, 0.06] }: PatinaOptions = {}): CrackledMaps {
  const { fbm, cells } = tileNoise(seed, size);
  const pullX = fbm([4, 9]), pullY = fbm([4, 9]), pull = size * 0.035;
  const broad = fbm([3, 6, 12]), mottle = fbm([14, 28, 56], 0.7), grit = fbm([size / 8, size / 4], 0.7);
  const big = cells(figure[0]), small = cells(figure[1]);
  const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
  const smooth = (a: number, b: number, v: number): number => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };

  const C = surface(size), O = surface(size), H = surface(size);
  const ci = C.x.createImageData(size, size), oi = O.x.createImageData(size, size), hi = H.x.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const ax = x + (pullX(x, y) - 0.5) * 2 * pull, ay = y + (pullY(x, y) - 0.5) * 2 * pull;
      const b = broad(x, y), m = mottle(x, y), g = grit(x, y);
      const wide = big(ax, ay), wideEdge = wide[1] - wide[0];
      const near = small(ax, ay), fineEdge = near[1] - near[0];
      const where = smooth(0.45, 0.64, 0.55 * b + 0.45 * m);                   // the gold shows in patches
      const vein = crackle * Math.max((1 - smooth(0, line[0], wideEdge)) * (run + (1 - run) * where), (1 - smooth(0, line[1], fineEdge)) * where * fine);
      const leaf = crackle * where * smooth(0.64, 0.8, g) * flakes;
      const au = clamp01(vein + leaf) * 0.9;
      const tone = 1 - 0.08 * cloud + cloud * (1.2 * (b - 0.5) + 0.9 * (m - 0.5) + 0.3 * (g - 0.5));
      const o = (y * size + x) * 4;
      for (let c = 0; c < 3; c++) ci.data[o + c] = at(tint, c) * tone * (1 - au) + at(gold, c) * au * (0.8 + 0.4 * g);   // (the array clamps)
      oi.data[o] = 255;
      oi.data[o + 1] = 255 * clamp01(rough[0] + cloud * (0.3 * (m - 0.5) + 0.1 * (g - 0.5)) + (rough[1] - rough[0]) * au);
      oi.data[o + 2] = 255 * clamp01(metal[0] * (1 + 0.32 * (b - 0.5)) + (metal[1] - metal[0]) * au);
      hi.data[o] = hi.data[o + 1] = hi.data[o + 2] = 255 * clamp01(0.5 + cloud * (0.3 * (g - 0.5) + 0.25 * (m - 0.5)) - cut * vein);
      ci.data[o + 3] = oi.data[o + 3] = hi.data[o + 3] = 255;
    }
  }
  C.x.putImageData(ci, 0, 0); O.x.putImageData(oi, 0, 0); H.x.putImageData(hi, 0, 0);
  return { map: finish(C.c), orm: finish(O.c, { srgb: false }), bump: finish(H.c, { srgb: false }) };
}

/**
 * Patinated bronze: dark, browned metal with gold showing through it, mottled a hand across and finer, the gold in
 * patches as a crackle of fine veins and a few flakes. Where there is gold the surface is smoother and wholly metal.
 */
function paintPatinaBronze(options: PatinaOptions = {}): CrackledMaps {
  return crackled(options);
}

/** Veined marble, polished: a stone of one colour, softly clouded, with a second colour running through it in veins. */
function paintVeinedMarble({ size = 512, seed = 1, tint = [236, 232, 224], vein = [168, 134, 86], veins = 0.6, figure = [4, 10], cloud = 0.2, leaf = false, run, fine, line }: MarbleOptions = {}): CrackledMaps {
  return crackled({
    size, seed, tint, gold: vein, crackle: veins, figure, cloud, flakes: 0, rough: [0.3, leaf ? 0.25 : 0.34], metal: [0, leaf ? 1 : 0], cut: 0.12,
    // (left out, they take the bronze's defaults)
    ...(run !== undefined ? { run } : {}), ...(fine !== undefined ? { fine } : {}), ...(line !== undefined ? { line } : {}),
  });
}

/** Patinated bronze, as colour, roughness-and-metalness and height maps. */
export const patinaBronze = defineRecipe("kit/patina-bronze", paintPatinaBronze);
/** Veined marble, as colour, roughness-and-metalness and height maps. */
export const veinedMarble = defineRecipe("kit/veined-marble", paintVeinedMarble);
