import * as THREE from "three";
import { defineRecipe } from "../../../assets/recipe.ts";
import { range, rng, type Random } from "../rng.ts";
import type { Ctx, Rgb } from "./canvas.ts";
import type { TileRect } from "./jungle-atlas-tiles.ts";

/** Baked textures and tile rectangles for a temperate pond and woodland foliage sheet. */

const WIDE = 2048, TALL = 1024;
const AT = {
  pad: [0, 0, 512, 512], padOld: [512, 0, 512, 512], spray: [1024, 0, 512, 512], litter: [1536, 0, 512, 512],
  frond: [0, 512, 256, 512], strand: [256, 512, 128, 512], heather: [384, 512, 128, 512], heatherB: [512, 512, 128, 512],
  petal: [640, 512, 128, 256], heart: [640, 768, 128, 128], plain: [768, 768, 64, 64],
  twig: [1024, 512, 512, 512],
} as const satisfies Record<string, readonly [number, number, number, number]>;

/** Tile names on the pond atlas. */
export type PondTileName = keyof typeof AT;
/** UV tile map for the pond atlas. */
export type PondTiles = Record<PondTileName, TileRect>;

/** Result of the `kit/pond-atlas` bake recipe: albedo/alpha sheet, emissive glow map, and tile UVs. */
export interface PondAtlasAssets {
  readonly texture: THREE.DataTexture;
  readonly glow: THREE.CanvasTexture;
  readonly tiles: PondTiles;
}

const rgb = (c: Rgb, a = 1): string => `rgba(${Math.round(c[0])}, ${Math.round(c[1])}, ${Math.round(c[2])}, ${a})`;
const mixc = (a: Rgb, b: Rgb, t: number): Rgb => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const shade = (c: Rgb, k: number): Rgb => [c[0] * k, c[1] * k, c[2] * k];

/** One plain leaf from `(x, y)`, `long` along angle `a` (radians), `wide` across, `point` 0 (round) to 1 (sharp). */
function leaf(g: Ctx, x: number, y: number, a: number, long: number, wide: number, tone: Rgb, point = 0.5): void {
  const dx = Math.cos(a), dy = Math.sin(a), sx = -dy, sy = dx, belly = 0.45 - 0.15 * point;
  g.fillStyle = rgb(tone);
  g.beginPath(); g.moveTo(x, y);
  g.bezierCurveTo(x + dx * long * 0.08 + sx * wide, y + dy * long * 0.08 + sy * wide, x + dx * long * (belly + 0.4) + sx * wide * (1 - 0.5 * point), y + dy * long * (belly + 0.4) + sy * wide * (1 - 0.5 * point), x + dx * long, y + dy * long);
  g.bezierCurveTo(x + dx * long * (belly + 0.4) - sx * wide * (1 - 0.5 * point), y + dy * long * (belly + 0.4) - sy * wide * (1 - 0.5 * point), x + dx * long * 0.08 - sx * wide, y + dy * long * 0.08 - sy * wide, x, y);
  g.fill();
  g.strokeStyle = rgb(shade(tone, 0.74)); g.lineWidth = Math.max(1, wide * 0.09);
  g.beginPath(); g.moveTo(x, y); g.lineTo(x + dx * long * 0.9, y + dy * long * 0.9); g.stroke();
}

function paintPad(g: Ctx, w: number, h: number, r: Random, old = false): Rgb {
  const cx = w / 2, cy = h / 2, R = w * 0.47;
  const mid: Rgb = old ? [112, 108, 46] : [74, 126, 44], rim: Rgb = old ? [124, 64, 36] : [44, 92, 36], pale: Rgb = old ? [150, 140, 70] : [124, 170, 72];
  g.beginPath();
  for (let i = 0; i <= 96; i++) {
    const a = Math.PI / 2 + 0.11 + (i / 96) * (Math.PI * 2 - 0.22), rr = R * (1 + 0.018 * Math.sin(a * 7 + 1) + 0.012 * Math.sin(a * 13));
    if (i) g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    else g.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
  }
  g.lineTo(cx, cy + R * 0.06); g.closePath();
  const fill = g.createRadialGradient(cx, cy, R * 0.05, cx, cy, R);
  fill.addColorStop(0, rgb(mixc(mid, pale, 0.45))); fill.addColorStop(0.55, rgb(mid)); fill.addColorStop(0.9, rgb(mixc(mid, rim, 0.6))); fill.addColorStop(1, rgb(rim));
  g.fillStyle = fill; g.fill();
  g.save(); g.clip();
  for (let i = 0; i < 26; i++) {
    const a = r() * 6.28, d = R * Math.sqrt(r()), s = R * range(r, 0.08, 0.26);
    g.fillStyle = rgb(r() < 0.5 ? shade(mid, 0.78) : mixc(mid, pale, 0.6), 0.16); g.beginPath(); g.ellipse(cx + Math.cos(a) * d, cy + Math.sin(a) * d, s, s * range(r, 0.5, 1), a, 0, 6.2832); g.fill();
  }
  g.lineCap = "round";
  for (let i = 0; i < 17; i++) {
    const a = Math.PI / 2 + 0.2 + (i / 16) * (Math.PI * 2 - 0.4);
    g.strokeStyle = rgb(pale, 0.5); g.lineWidth = w * 0.006;
    g.beginPath(); g.moveTo(cx, cy); g.quadraticCurveTo(cx + Math.cos(a + 0.05) * R * 0.5, cy + Math.sin(a + 0.05) * R * 0.5, cx + Math.cos(a) * R * 0.94, cy + Math.sin(a) * R * 0.94); g.stroke();
    for (const side of [-1, 1]) { g.strokeStyle = rgb(pale, 0.3); g.lineWidth = w * 0.003; g.beginPath(); g.moveTo(cx + Math.cos(a) * R * 0.55, cy + Math.sin(a) * R * 0.55); g.lineTo(cx + Math.cos(a + side * 0.09) * R * 0.9, cy + Math.sin(a + side * 0.09) * R * 0.9); g.stroke(); }
  }
  if (old) for (let i = 0; i < 9; i++) { const a = r() * 6.28, d = R * range(r, 0.3, 0.9), s = R * range(r, 0.03, 0.08); g.fillStyle = rgb([92, 52, 26], 0.55); g.beginPath(); g.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, s, 0, 6.2832); g.fill(); }
  g.restore();
  if (old) {
    g.globalCompositeOperation = "destination-out";
    for (let i = 0; i < 5; i++) { const a = r() * 6.28; g.beginPath(); g.arc(cx + Math.cos(a) * R * 1.02, cy + Math.sin(a) * R * 1.02, R * range(r, 0.05, 0.13), 0, 6.2832); g.fill(); }
    g.globalCompositeOperation = "source-over";
  }
  return mid;
}

function paintSpray(g: Ctx, w: number, h: number, r: Random, sparse = false): Rgb {
  const base: Rgb = sparse ? [118, 152, 54] : [70, 118, 42], wood: Rgb = [70, 58, 40];
  g.lineCap = "round";
  const twigs = sparse ? 10 : 15;
  for (let i = 0; i < twigs; i++) {
    const fan = (i / (twigs - 1) - 0.5) * 2.5 + range(r, -0.16, 0.16), a = -Math.PI / 2 + fan, bend = range(r, -0.55, 0.55) - fan * (sparse ? 0.55 : 0.25);
    const long = h * range(r, 0.5, 0.97) * (1 - 0.2 * Math.abs(fan));
    const at = (t: number): [number, number, number] => { const q = a + bend * t * 0.5; return [w / 2 + Math.cos(q) * long * t, h * 0.99 + Math.sin(q) * long * t, a + bend * t]; };
    g.strokeStyle = rgb(wood); g.lineWidth = w * 0.006;
    g.beginPath(); g.moveTo(w / 2, h * 0.99);
    for (let s = 1; s <= 8; s++) { const [x, y] = at(s / 8); g.lineTo(x, y); }
    g.stroke();
    const n = Math.max(4, Math.round(long / (w * (sparse ? 0.06 : 0.04))));
    for (let j = 0; j <= n; j++) {
      const t = 0.16 + 0.84 * ((j + r() * 0.8) / (n + 0.8)), [x0, y0, q] = at(Math.min(1, t)), side = j % 2 ? 1 : -1, tip = j === n;
      const out = tip ? 0 : w * range(r, 0, 0.07), turn = q + (tip ? 0 : side * range(r, 0.6, 1.35)), x = x0 + Math.cos(turn) * out, y = y0 + Math.sin(turn) * out;
      if (x < w * 0.04 || x > w * 0.96 || y < h * 0.03) continue;
      if (out > w * 0.015) { g.strokeStyle = rgb(wood); g.lineWidth = w * 0.004; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x, y); g.stroke(); }
      const tone = shade(mixc(base, [160, 168, 56], r() < 0.16 ? 0.55 : 0), range(r, 0.64, 1.24));
      const leafLong = w * (sparse ? range(r, 0.05, 0.072) : range(r, 0.06, 0.088));
      leaf(g, x, y, turn + range(r, -0.3, 0.3), leafLong, leafLong * (sparse ? 0.4 : 0.48), tone, sparse ? 0.9 : 0.2);
    }
  }
  return base;
}

function paintHeather(g: Ctx, w: number, h: number, r: Random, pale = false): Rgb {
  const bell: Rgb = pale ? [186, 140, 204] : [142, 86, 176], deep: Rgb = pale ? [150, 104, 176] : [98, 56, 136], green: Rgb = [58, 84, 40];
  g.lineCap = "round";
  const stems = [{ x: w * 0.5, lean: range(r, -0.05, 0.05), top: 0.04 }, { x: w * 0.42, lean: -0.22, top: 0.2 }, { x: w * 0.58, lean: 0.22, top: 0.16 }];
  for (const s of stems) {
    const at = (t: number): [number, number] => [s.x + s.lean * w * 2.2 * t * t + Math.sin(t * 7 + s.x) * w * 0.02, h * (0.99 - (0.99 - s.top) * t)];
    g.strokeStyle = rgb([84, 62, 40]); g.lineWidth = w * 0.035;
    g.beginPath(); g.moveTo(...at(0)); for (let i = 1; i <= 12; i++) g.lineTo(...at(i / 12)); g.stroke();
    for (let i = 0; i < 70; i++) {
      const t = r(), [x, y] = at(t), a = (r() < 0.5 ? -1 : 1) * range(r, 0.5, 1.3) - Math.PI / 2, long = w * range(r, 0.06, 0.11);
      g.strokeStyle = rgb(shade(green, range(r, 0.8, 1.4))); g.lineWidth = w * 0.022;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * long, y + Math.sin(a) * long); g.stroke();
    }
    for (let i = 0; i < 64; i++) {
      const t = 0.3 + 0.7 * Math.sqrt(r()), [x, y] = at(t), off = w * range(r, -0.09, 0.09), k = range(r, 0.8, 1.2);
      g.fillStyle = rgb(shade(mixc(deep, bell, r()), k)); g.beginPath(); g.ellipse(x + off, y + w * range(r, -0.03, 0.03), w * range(r, 0.03, 0.05), w * range(r, 0.04, 0.065), 0, 0, 6.2832); g.fill();
    }
  }
  return mixc(green, bell, 0.6);
}

type TilePainter = (g: Ctx, w: number, h: number, r: Random) => Rgb;

const PAINT: Record<PondTileName, TilePainter> = {
  pad: (g, w, h, r) => paintPad(g, w, h, r, false),
  padOld: (g, w, h, r) => paintPad(g, w, h, r, true),
  petal(g, w, h) {
    const cx = w / 2;
    g.beginPath(); g.moveTo(cx, h * 0.99);
    g.bezierCurveTo(cx - w * 0.5, h * 0.82, cx - w * 0.47, h * 0.3, cx, h * 0.02);
    g.bezierCurveTo(cx + w * 0.47, h * 0.3, cx + w * 0.5, h * 0.82, cx, h * 0.99);
    g.closePath();
    const fill = g.createLinearGradient(0, h, 0, 0);
    fill.addColorStop(0, rgb([232, 214, 150])); fill.addColorStop(0.22, rgb([246, 240, 224])); fill.addColorStop(1, rgb([252, 251, 248]));
    g.fillStyle = fill; g.fill();
    g.save(); g.clip();
    g.strokeStyle = rgb([196, 198, 204], 0.4); g.lineWidth = Math.max(1, w * 0.012);
    for (let i = -3; i <= 3; i++) { g.beginPath(); g.moveTo(cx + i * w * 0.035, h * 0.97); g.quadraticCurveTo(cx + i * w * 0.14, h * 0.5, cx + i * w * 0.04, h * 0.06); g.stroke(); }
    g.restore();
    return [246, 242, 232];
  },
  heart(g, w, h, r) {
    const cx = w / 2, cy = h / 2;
    g.lineCap = "round";
    for (let i = 0; i < 64; i++) {
      const a = r() * 6.28, long = w * range(r, 0.2, 0.46), t = r();
      g.strokeStyle = rgb(mixc([250, 196, 40], [232, 132, 22], t)); g.lineWidth = w * range(r, 0.035, 0.06);
      g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * long, cy + Math.sin(a) * long); g.stroke();
    }
    g.fillStyle = rgb([226, 150, 30]); g.beginPath(); g.arc(cx, cy, w * 0.12, 0, 6.2832); g.fill();
    return [244, 186, 40];
  },
  spray: (g, w, h, r) => paintSpray(g, w, h, r, false),
  twig: (g, w, h, r) => paintSpray(g, w, h, r, true),
  strand(g, w, h, r) {
    const base: Rgb = [112, 146, 62];
    g.lineCap = "round";
    g.strokeStyle = rgb([104, 108, 48]); g.lineWidth = w * 0.03;
    const xAt = (t: number): number => w / 2 + Math.sin(t * 5.3) * w * 0.05;
    g.beginPath(); g.moveTo(xAt(0), h); for (let s = 1; s <= 16; s++) g.lineTo(xAt(s / 16), h * (1 - (s / 16) * 0.97)); g.stroke();
    const n = 30;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, side = i % 2 ? 1 : -1, x = xAt(t), y = h * (1 - t * 0.97);
      leaf(g, x, y, -Math.PI / 2 + side * range(r, 0.3, 0.62), w * range(r, 0.5, 0.74) * (1 - 0.3 * t), w * range(r, 0.055, 0.08), shade(mixc(base, [170, 176, 80], r() * 0.5), range(r, 0.8, 1.15)), 1);
    }
    return base;
  },
  frond(g, w, h, r) {
    const mid = w / 2, pairs = 27;
    for (let i = 0; i < pairs; i++) {
      const t = i / (pairs - 1), y = h - 16 - t * (h - 36);
      const len = w * 0.47 * Math.pow(1 - t, 0.72) * Math.min(1, 0.35 + t * 6), rise = len * (0.3 + 0.3 * t), wide = 3 + 6.5 * (1 - t);
      for (const side of [-1, 1]) {
        const k = 0.72 + 0.5 * r();
        g.fillStyle = rgb([84 * k, 140 * k, 42 * k]);
        g.beginPath();
        g.moveTo(mid, y + wide * 0.5);
        g.quadraticCurveTo(mid + side * len * 0.5, y - rise * 0.2 + wide, mid + side * len, y - rise);
        g.quadraticCurveTo(mid + side * len * 0.45, y - rise * 0.75 - wide, mid, y - wide * 0.5);
        g.closePath();
        g.fill();
      }
    }
    g.strokeStyle = "rgb(96, 124, 48)"; g.lineWidth = 3;
    g.beginPath(); g.moveTo(mid, h - 2); g.lineTo(mid, 12); g.stroke();
    return [84, 136, 44];
  },
  heather: (g, w, h, r) => paintHeather(g, w, h, r, false),
  heatherB: (g, w, h, r) => paintHeather(g, w, h, r, true),
  litter(g, w, h, r) {
    const tones: readonly Rgb[] = [[196, 150, 44], [170, 112, 40], [128, 84, 38], [182, 164, 60]];
    for (let q = 0; q < 4; q++) {
      const cx = (q % 2) * w / 2 + w / 4, cy = Math.floor(q / 2) * h / 2 + h / 4, a = r() * 6.28, long = w * range(r, 0.3, 0.38), tone = shade(tones[q] as Rgb, range(r, 0.85, 1.1));
      leaf(g, cx - Math.cos(a) * long * 0.5, cy - Math.sin(a) * long * 0.5, a, long, long * range(r, 0.3, 0.4), tone, 0.35);
      g.strokeStyle = rgb(shade(tone, 0.6)); g.lineWidth = w * 0.008;
      g.beginPath(); g.moveTo(cx - Math.cos(a) * long * 0.5, cy - Math.sin(a) * long * 0.5); g.lineTo(cx - Math.cos(a) * long * 0.68, cy - Math.sin(a) * long * 0.68); g.stroke();
    }
    return [170, 124, 44];
  },
  plain(g, w, h) { g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); return [255, 255, 255]; },
};
const SOLID: ReadonlySet<PondTileName> = new Set<PondTileName>(["plain"]);

function paintPondAtlas({ seed = 1 }: { readonly seed?: number } = {}): PondAtlasAssets {
  const sheet = document.createElement("canvas");
  sheet.width = WIDE; sheet.height = TALL;
  const S = sheet.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
  const data = new Uint8Array(WIDE * TALL * 4);
  const tiles = {} as Record<PondTileName, TileRect>;
  let n = 0;
  for (const [name, [x, y, w, h]] of Object.entries(AT) as [PondTileName, readonly [number, number, number, number]][]) {
    const tile = document.createElement("canvas");
    tile.width = w; tile.height = h;
    const g = tile.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
    const base = PAINT[name](g, w, h, rng(seed * 97 + 31 * ++n));
    S.fillStyle = rgb(base); S.fillRect(x, y, w, h);
    S.drawImage(tile, x, y);
    const colour = S.getImageData(x, y, w, h).data, alpha = g.getImageData(0, 0, w, h).data, solid = SOLID.has(name);
    for (let j = 0; j < h; j++) {
      const row = (TALL - 1 - (y + j)) * WIDE + x;
      for (let i = 0; i < w; i++) {
        const o = (row + i) * 4, s = (j * w + i) * 4;
        data[o] = colour[s] as number; data[o + 1] = colour[s + 1] as number; data[o + 2] = colour[s + 2] as number;
        data[o + 3] = solid ? 255 : (alpha[s + 3] as number);
      }
    }
    const pad = solid ? 2.5 : 0.5;
    tiles[name] = [(x + pad) / WIDE, 1 - (y + h - pad) / TALL, (x + w - pad) / WIDE, 1 - (y + pad) / TALL];
  }
  const texture = new THREE.DataTexture(data, WIDE, TALL, THREE.RGBAFormat);
  texture.name = "pond-atlas";
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.LinearFilter; texture.minFilter = THREE.LinearMipmapLinearFilter; texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;

  // Night emissive map: water lily petals and stamen heart, quarter resolution.
  const lit = document.createElement("canvas");
  lit.width = WIDE / 4; lit.height = TALL / 4;
  const L = lit.getContext("2d") as CanvasRenderingContext2D;
  L.fillStyle = "#000"; L.fillRect(0, 0, lit.width, lit.height);
  {
    const x = AT.petal[0] / 4, y = AT.petal[1] / 4, w = AT.petal[2] / 4, h = AT.petal[3] / 4;
    const g = L.createLinearGradient(0, y + h, 0, y);
    g.addColorStop(0, "#ffd890"); g.addColorStop(0.4, "#e6ecff"); g.addColorStop(1, "#8fa0c8");
    L.fillStyle = g; L.fillRect(x, y, w, h);
    const hx = AT.heart[0] / 4, hy = AT.heart[1] / 4, hw = AT.heart[2] / 4, hh = AT.heart[3] / 4;
    L.fillStyle = "#ffc860"; L.fillRect(hx, hy, hw, hh);
  }
  const glow = new THREE.CanvasTexture(lit);
  glow.name = "pond-atlas-glow";
  glow.colorSpace = THREE.SRGBColorSpace;
  return { texture, glow, tiles };
}

/** Bake recipe for the pond foliage atlas: colour/alpha sheet, emissive glow map, and tile UVs. */
export const pondAtlas = defineRecipe("kit/pond-atlas", paintPondAtlas);
