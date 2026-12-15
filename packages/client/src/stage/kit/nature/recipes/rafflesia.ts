import * as THREE from "three";
import { range, rng } from "../../rng.ts";
import { emptyFoliage, foliageGeometry, sweep, type RgbTuple, type TileRect } from "./foliage.ts";

/** Options for `rafflesiaShape`. Radius in metres. */
export interface RafflesiaOptions {
  readonly tiles: { readonly petal: TileRect; readonly plain: TileRect };
  readonly seed?: number;
  /** Outer radius to the tips of the lobes, metres. */
  readonly radius?: number;
  readonly lobes?: number;
}

/** Giant corpse flower geometry, inner emissive glow disc, and throat mouth point `[x, y, z]`. */
export interface RafflesiaResult {
  readonly geometry: THREE.BufferGeometry;
  readonly glow: THREE.BufferGeometry;
  readonly throat: [number, number, number];
}

const RING: readonly (readonly [number, number])[] = [[0.5, 0.06], [0.485, 0.17], [0.44, 0.27], [0.37, 0.32], [0.3, 0.31], [0.255, 0.255]];
const BOWL: readonly (readonly [number, number])[] = [[0.255, 0.255], [0.27, 0.18], [0.33, 0.09], [0.31, 0.02], [0.17, 0.0], [0, 0.015]];
const BOWL_TINT: readonly RgbTuple[] = [[0.4, 0.05, 0.03], [0.13, 0.018, 0.015], [0.07, 0.01, 0.01], [0.1, 0.014, 0.01], [0.36, 0.08, 0.02], [0.6, 0.2, 0.04]];

/** Giant warted rafflesia flower lying on `y = 0`, wearing `jungleAtlas` `petal` and `plain` tiles. */
export function rafflesiaShape({ tiles, seed = 1, radius = 1.5, lobes = 5 }: RafflesiaOptions): RafflesiaResult {
  const r = rng(seed * 947 + 13), out = emptyFoliage(), R = radius, P = tiles.petal, plain = tiles.plain, spin = r() * 6.28;
  const pu = (u: number): number => P[0] + (P[2] - P[0]) * u, pv = (v: number): number => P[1] + (P[3] - P[1]) * v;

  const ACROSS = 8, ALONG = 8;
  for (let i = 0; i < lobes; i++) {
    const a = spin + (i / lobes) * 6.2832 + range(r, -0.08, 0.08), dx = Math.cos(a), dz = Math.sin(a), sx = -dz, sz = dx, base = out.position.length / 3;
    const far = R * range(r, 0.93, 1.06), wide = R * range(r, 0.47, 0.54), over = i % 2 ? 0.03 * R : 0, wob = r() * 6.28;
    const u0 = range(r, 0, 0.3), v0 = range(r, 0, 0.3), span = 0.7;
    for (let j = 0; j <= ALONG; j++) {
      const v = j / ALONG, reach = R * 0.34 + (far - R * 0.34) * v;
      const half = wide * (v < 0.45 ? 0.62 + 0.38 * Math.sin((Math.PI / 2) * (v / 0.45)) : Math.sqrt(Math.max(0, 1 - ((v - 0.45) / 0.55) ** 2.2)));
      for (let k = 0; k <= ACROSS; k++) {
        const u = (k / ACROSS) * 2 - 1, edge = u * u * u * u;
        const y = R * (0.12 * (1 - v) + 0.15 * Math.sin(Math.PI * Math.min(1, v * 1.05)) ** 0.8 * (1 - 0.7 * edge) - 0.12 * edge * (0.5 + 0.5 * v) - 0.06 * v ** 5 + 0.022 * Math.sin(u * 2.6 + wob) * v) + over;
        const bow = 1 - 0.06 * u * u;
        out.position.push(dx * reach * bow + sx * half * u, Math.max(y, 0.004 * R), dz * reach * bow + sz * half * u);
        out.uv.push(pu(u0 + span * (k / ACROSS)), pv(v0 + span * v));
        out.bend.push(0);
        const k2 = (0.92 + 0.16 * r()) * (1 - 0.5 * edge * edge) * (1 - 0.12 * v);
        out.color.push(k2, k2 * (0.92 + 0.08 * (1 - v)), k2 * 0.9);
      }
      if (j) for (let k = 0; k < ACROSS; k++) { const p = base + (j - 1) * (ACROSS + 1) + k, q = p + ACROSS + 1; out.index.push(p, q, p + 1, p + 1, q, q + 1); }
    }
  }

  const SIDES = 28;
  const lathe = (profile: readonly (readonly [number, number])[], tintAt: (j: number) => RgbTuple, tile: TileRect): void => {
    const base = out.position.length / 3;
    profile.forEach(([rad, y], j) => {
      const t = tintAt(j);
      for (let k = 0; k <= SIDES; k++) {
        const a = (k / SIDES) * 6.2832, bump = tile === P ? 1 + 0.035 * Math.sin(a * 5 + spin) : 1;
        out.position.push(Math.cos(a) * rad * R * bump, y * R, Math.sin(a) * rad * R * bump);
        if (tile === P) out.uv.push(pu(0.12 + 0.76 * (((k / SIDES) * 3) % 1 < 0.5 ? (((k / SIDES) * 3) % 1) * 2 : 2 - (((k / SIDES) * 3) % 1) * 2)), pv(0.1 + 0.11 * j));
        else out.uv.push((tile[0] + tile[2]) / 2, (tile[1] + tile[3]) / 2);
        out.bend.push(0); out.color.push(t[0], t[1], t[2]);
      }
      if (j) for (let k = 0; k < SIDES; k++) { const p = base + (j - 1) * (SIDES + 1) + k, q = p + SIDES + 1; out.index.push(p, p + 1, q, p + 1, q + 1, q); }
    });
  };
  lathe(RING, (j) => { const k = 1.08 - 0.05 * j; return [k, k * 0.86, k * 0.8]; }, P);
  lathe(BOWL, (j) => BOWL_TINT[j] as RgbTuple, plain);
  for (let i = 0; i < 11; i++) {
    const a = i * 2.39996, d = R * 0.035 * Math.sqrt(i + 0.3), tall = R * range(r, 0.06, 0.11), x = Math.cos(a) * d, z = Math.sin(a) * d;
    sweep(out, { path: [[x, R * 0.005, z], [x * 1.25, R * 0.005 + tall, z * 1.25]], radius: [R * 0.016, R * 0.004], sides: 4, tile: plain, tint: [[0.55, 0.12, 0.03], [0.95, 0.4, 0.08]] });
  }

  const glow = new THREE.CircleGeometry(R * 0.29, 24).rotateX(-Math.PI / 2).translate(0, R * 0.06, 0);
  glow.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: glow.getAttribute("position").count }, (_, i) => (i === 0 ? [1, 1, 1] : [0.06, 0.03, 0.02])).flat(), 3));
  return { geometry: foliageGeometry(out), glow, throat: [0, R * 0.26, 0] };
}
