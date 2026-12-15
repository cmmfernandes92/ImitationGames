import * as THREE from "three";
import { hexAt, hexDistance, hexKey, parseHex, type HexKey } from "./hex.ts";

/** Side of the cell data texture read by the march shader (`q, r` in `[-8, 7]`). */
export const GRID = 16;

/** Axial coordinate offset into the cell data texture (`t = c + HALF`). */
export const HALF = 8;

/** Axial distance of the board's outer edge; cells strictly beyond this lie on the outer rim. */
const RIM_DISTANCE = 3;

/** Optional timing overrides when playing a spread. */
export interface SpreadOptions {
  /** Per-hex wait in seconds before a newly fogged hex starts coming in (overrides default rim/edge/inner delays). */
  readonly wait?: ReadonlyMap<HexKey, number>;
}

/** Configuration for the per-cell fog grid and height query. */
export interface CellGridOptions {
  /** Hex circumradius, metres. */
  readonly size: number;
  /** Fog heights after 1, 2 and 3 nights, metres. */
  readonly heights: readonly [number, number, number];
  /** Ground height at `(x, z)`, metres. */
  readonly heightAt: (x: number, z: number) => number;
  /** Called whenever cell texture data changes, with whether any cell currently shows fog. */
  readonly onWrite?: (any: boolean) => void;
}

/** Per-cell fog state, 16×16 GPU data texture, animation tweens and height queries. */
export interface CellGrid {
  /** 16×16 RGBA float texture (`r` age, `g` fill, `b` surge) indexed by `(q + 8, r + 8)`. */
  readonly texture: THREE.DataTexture;
  /** Backing float buffer of `texture` (1024 floats). */
  readonly data: Float32Array;
  /** True while at least one hex has positive age and positive fill. */
  readonly any: boolean;
  /** Target nights per currently fogged hex (values > 0). */
  readonly nights: ReadonlyMap<HexKey, number>;
  /** Sets all hexes to their given fog age (nights) at once, clearing any hex absent or ≤ 0. */
  set(nights: ReadonlyMap<HexKey, number>): void;
  /** Animates newly fogged hexes coming in and already-fogged hexes ageing to their new nights. */
  spread(nights: ReadonlyMap<HexKey, number>, options?: SpreadOptions): void;
  /** Briefly lifts and thickens the fog on one already-fogged hex, then lets it sink back. */
  surge(key: HexKey): void;
  /** Advances active tweens and surges by `dt` seconds. */
  update(dt: number): void;
  /**
   * World height (metres) of the fog top at `(x, z)`, using target ages/surges so camera placement stays clear after
   * motion finishes; `−Infinity` where there is no fog. `reach` expands the query horizontally in metres.
   */
  fogTop(x: number, z: number, reach?: number): number;
  dispose(): void;
}

interface Tween {
  wait: number;
  time: number;
  readonly over: number;
  readonly age: readonly [number, number];
  readonly fill: readonly [number, number];
}

interface Surge {
  t: number;
  readonly base: number;
}

interface Cell {
  readonly key: HexKey;
  readonly q: number;
  readonly r: number;
  readonly distance: number;
  readonly at: number;
  age: number;
  fill: number;
  lift: number;
  tween: Tween | null;
  surge: Surge | null;
}

const ease = (x: number): number => x * x * (3 - 2 * x);

/** Creates the 16×16 cell state store and data texture for hex-cell fog. */
export function makeCellGrid({ size, heights, heightAt, onWrite }: CellGridOptions): CellGrid {
  const data = new Float32Array(GRID * GRID * 4);
  const texture = new THREE.DataTexture(data, GRID, GRID, THREE.RGBAFormat, THREE.FloatType);
  texture.minFilter = texture.magFilter = THREE.NearestFilter;
  texture.needsUpdate = true;

  const cells = new Map<HexKey, Cell>();
  let any = false;

  function cellFor(k: HexKey): Cell | null {
    const existing = cells.get(k);
    if (existing) return existing;
    const { q, r } = parseHex(k);
    const tx = q + HALF;
    const ty = r + HALF;
    if (!Number.isInteger(q) || !Number.isInteger(r) || tx < 0 || ty < 0 || tx >= GRID || ty >= GRID) return null;
    const normalized = hexKey(q, r);
    const again = cells.get(normalized);
    if (again) return again;
    const cell: Cell = {
      key: normalized,
      q,
      r,
      distance: hexDistance(normalized),
      at: (ty * GRID + tx) * 4,
      age: 0,
      fill: 0,
      lift: 0,
      tween: null,
      surge: null,
    };
    cells.set(normalized, cell);
    return cell;
  }

  function write(): void {
    any = false;
    for (const c of cells.values()) {
      data[c.at] = c.age + c.lift;
      data[c.at + 1] = c.fill;
      data[c.at + 2] = c.surge ? Math.min(1, c.lift / 0.5) : 0;
      if (c.age > 0 && c.fill > 0) any = true;
    }
    texture.needsUpdate = true;
    onWrite?.(any);
  }

  function hasTween(): boolean {
    for (const c of cells.values()) if (c.tween) return true;
    return false;
  }

  return {
    texture,
    data,
    get any() {
      return any;
    },
    get nights() {
      const out = new Map<HexKey, number>();
      for (const c of cells.values()) {
        const target = c.tween ? c.tween.age[1] : c.age;
        if (target > 0) out.set(c.key, target);
      }
      return out;
    },
    set(next) {
      for (const c of cells.values()) {
        c.tween = null;
        c.surge = null;
        c.lift = 0;
        c.age = 0;
        c.fill = 0;
      }
      for (const [k, raw] of next) {
        const age = Math.max(0, Number(raw) || 0);
        if (age <= 0) continue;
        const c = cellFor(k);
        if (!c) continue;
        c.age = age;
        c.fill = 1;
      }
      write();
    },
    spread(next, options) {
      for (const [k, raw] of next) {
        const age = Number(raw) || 0;
        if (age <= 0) continue;
        const c = cellFor(k);
        if (!c) continue;
        if (c.age > 0) {
          const goal = c.tween ? c.tween.age[1] : c.age;
          if (age === goal) continue;
          c.tween = { wait: 0, time: 0, over: 7, age: [c.age, age], fill: [c.fill, 1] };
        } else {
          const onRim = c.distance > RIM_DISTANCE;
          const defaultWait = onRim ? 0 : c.distance === RIM_DISTANCE ? 2.2 : 0.6;
          c.age = age;
          c.fill = 0;
          c.tween = {
            wait: options?.wait?.get(k) ?? defaultWait,
            time: 0,
            over: onRim ? 4 : 7,
            age: [age, age],
            fill: [0, 1],
          };
        }
      }
      write();
    },
    surge(k) {
      const c = cells.get(k);
      if (c && c.age > 0) c.surge = { t: 0, base: c.age };
    },
    update(dt) {
      let moved = false;
      for (const c of cells.values()) {
        if (c.surge) {
          moved = true;
          c.surge.t += dt;
          const k = Math.min(1, c.surge.t / 4.2);
          // climbs, holds briefly, then sinks back
          c.lift = 0.6 * ease(Math.min(1, k / 0.26)) * (1 - ease(Math.max(0, (k - 0.72) / 0.28)));
          if (k >= 1) {
            c.surge = null;
            c.lift = 0;
          }
        }
        const w = c.tween;
        if (!w) continue;
        moved = true;
        if (w.wait > 0) {
          w.wait -= dt;
          continue;
        }
        w.time = Math.min(w.over, w.time + dt);
        const x = w.time / w.over;
        c.age = w.age[0] + (w.age[1] - w.age[0]) * ease(x);
        c.fill = w.fill[0] + (w.fill[1] - w.fill[0]) * x;
        if (x >= 1) c.tween = null;
      }
      if (moved) write();
    },
    fogTop(x, z, reach = 0) {
      if (!any && !hasTween()) return -Infinity;
      const ageAt = (px: number, pz: number): number => {
        const { q, r } = hexAt(px, pz, size);
        const c = cells.get(hexKey(q, r));
        return c ? (c.tween ? Math.max(c.age, c.tween.age[1]) : c.age * c.fill) + (c.surge ? 0.6 : 0) : 0;
      };
      const age = reach
        ? Math.max(
            ageAt(x, z),
            ageAt(x + reach, z + reach * 0.5),
            ageAt(x - reach, z + reach * 0.5),
            ageAt(x, z - reach),
          )
        : ageAt(x, z);
      if (age <= 0) return -Infinity;
      const [h1, h2, h3] = heights;
      const tall =
        age < 1 ? h1 * Math.sqrt(age) : age < 2 ? h1 + (h2 - h1) * (age - 1) : h2 + (h3 - h2) * Math.min(age - 2, 1);
      // higher where the fog leans against a clear-hex boundary
      return heightAt(x, z) + tall * 1.25 + 0.2;
    },
    dispose() {
      texture.dispose();
    },
  };
}
