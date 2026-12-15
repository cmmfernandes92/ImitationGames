import * as THREE from "three";
import { defineRecipe } from "../../../assets/recipe.ts";
import { range, rng } from "../rng.ts";
import type { Ctx } from "./canvas.ts";
import type { TileRect } from "./jungle-atlas-tiles.ts";

/** Baked four-spray ivy and creeper foliage sheet, painted pale for per-card vertex tinting. */

const SIZE = 512, HALF = SIZE / 2;

/** Result of the `kit/ivy` bake recipe: 512×512 RGBA sheet and its four spray tile UVs. */
export interface IvyTextureAssets {
  readonly texture: THREE.DataTexture;
  readonly tiles: readonly TileRect[];
}

/** Lobed leaf outline: stalk at origin, tip at `(0, long)`. */
function leafPath(g: Ctx, long: number, lobes: 3 | 5): void {
  const pts: readonly (readonly [number, number])[] = lobes === 5
    ? [[0, 0.08], [-0.2, -0.04], [-0.5, 0.06], [-0.44, 0.3], [-0.24, 0.36], [-0.36, 0.66], [-0.12, 0.62], [0, 1], [0.12, 0.62], [0.36, 0.66], [0.24, 0.36], [0.44, 0.3], [0.5, 0.06], [0.2, -0.04]]
    : [[0, 0.06], [-0.26, -0.03], [-0.46, 0.2], [-0.3, 0.44], [-0.2, 0.7], [0, 1], [0.2, 0.7], [0.3, 0.44], [0.46, 0.2], [0.26, -0.03]];
  g.beginPath();
  const n = pts.length;
  const mid = (i: number): [number, number] => {
    const a = pts[i] as readonly [number, number], b = pts[(i + 1) % n] as readonly [number, number];
    return [((a[0] + b[0]) / 2) * long, ((a[1] + b[1]) / 2) * long];
  };
  g.moveTo(...mid(n - 1));
  for (let i = 0; i < n; i++) {
    const p = pts[i] as readonly [number, number];
    g.quadraticCurveTo(p[0] * long, p[1] * long, ...mid(i));
  }
  g.closePath();
}

function paintIvyTexture({ seed = 1 }: { readonly seed?: number } = {}): IvyTextureAssets {
  const r = rng(seed * 613 + 29), data = new Uint8Array(SIZE * SIZE * 4), tiles: TileRect[] = [];
  const BASE = [172, 180, 160] as const;
  for (let q = 0; q < 4; q++) {
    const tile = document.createElement("canvas");
    tile.width = tile.height = HALF;
    const g = tile.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
    const stems = 3 + Math.floor(r() * 2);
    g.lineCap = "round";
    for (let s = 0; s < stems; s++) {
      let x = HALF * range(r, 0.3, 0.7), y = HALF * range(r, 0.08, 0.3), way = Math.PI / 2 + range(r, -0.7, 0.7);
      const leaves = 6 + Math.floor(r() * 4);
      for (let i = 0; i < leaves; i++) {
        const step = HALF * range(r, 0.07, 0.11), nx = x + Math.cos(way) * step, ny = y + Math.sin(way) * step;
        g.strokeStyle = "rgb(96, 84, 60)"; g.lineWidth = 2.2;
        g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke();
        x = nx; y = ny; way += range(r, -0.5, 0.5);
        way = Math.max(0.5, Math.min(Math.PI - 0.5, way));
        const long = HALF * range(r, 0.15, 0.23) * (1 - 0.3 * (i / leaves)), turn = way + (i % 2 ? 1 : -1) * range(r, 0.7, 1.3), shade = range(r, 0.8, 1.08);
        g.save();
        g.translate(Math.max(long * 0.6, Math.min(HALF - long * 0.6, x)), Math.max(long * 0.5, Math.min(HALF - long, y)));
        g.rotate(turn - Math.PI / 2);
        leafPath(g, long, r() < 0.7 ? 5 : 3);
        const fill = g.createRadialGradient(0, long * 0.35, long * 0.05, 0, long * 0.4, long * 0.7);
        fill.addColorStop(0, `rgb(${Math.round(214 * shade)}, ${Math.round(220 * shade)}, ${Math.round(200 * shade)})`);
        fill.addColorStop(1, `rgb(${Math.round(150 * shade)}, ${Math.round(160 * shade)}, ${Math.round(138 * shade)})`);
        g.fillStyle = fill; g.fill();
        g.strokeStyle = "rgba(104, 110, 92, 0.9)"; g.lineWidth = 1.4; g.stroke();
        g.strokeStyle = "rgba(236, 240, 222, 0.85)"; g.lineWidth = 1.2;
        for (const [vx, vy] of [[0, 0.92], [-0.3, 0.58], [0.3, 0.58], [-0.4, 0.1], [0.4, 0.1]] as const) {
          g.beginPath(); g.moveTo(0, long * 0.06); g.lineTo(vx * long, vy * long); g.stroke();
        }
        g.restore();
      }
    }
    const px = g.getImageData(0, 0, HALF, HALF).data, ox = (q % 2) * HALF, oy = Math.floor(q / 2) * HALF;
    for (let j = 0; j < HALF; j++) {
      const row = (SIZE - 1 - (oy + j)) * SIZE + ox;
      for (let i = 0; i < HALF; i++) {
        const o = (row + i) * 4, s = (j * HALF + i) * 4, a = (px[s + 3] as number) / 255;
        data[o] = (px[s] as number) * a + BASE[0] * (1 - a);
        data[o + 1] = (px[s + 1] as number) * a + BASE[1] * (1 - a);
        data[o + 2] = (px[s + 2] as number) * a + BASE[2] * (1 - a);
        data[o + 3] = px[s + 3] as number;
      }
    }
    tiles.push([(ox + 1) / SIZE, 1 - (oy + HALF - 1) / SIZE, (ox + HALF - 1) / SIZE, 1 - (oy + 1) / SIZE]);
  }
  const texture = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat);
  texture.name = "ivy";
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter; texture.minFilter = THREE.LinearMipmapLinearFilter; texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return { texture, tiles };
}

/** Bake recipe for the ivy and creeper foliage sheet: RGBA texture and four spray tile UVs. */
export const ivyTexture = defineRecipe("kit/ivy", paintIvyTexture);
