import type { SectorId } from "@ig/hunger-games/contract";
import type * as THREE from "three";
import {
  HEX_FOG_DEFAULTS,
  hexBearing,
  hexDistance,
  hexKey,
  makeHexFog,
  type DepthSource,
  type HexFog,
  type HexFogLight,
  type HexFogOptions,
  type HexFogPass,
  type HexFogUniforms,
  type HexKey,
  type ResolvedHexFogOptions,
} from "../../../../../stage/kit/hex-fog/hex-fog.ts";
import { SECTORS } from "../../../board.ts";

/**
 * Hunger Games sector-closure rules driving the kit's raymarched `HexFog`: maps sector night counts to per-hex
 * fog ages across rings 1–3 and the outer rim (ring 4), preserving exact spread timings including multi-ring jumps.
 */

export { HEX_FOG_DEFAULTS as CLOSURE_DEFAULTS };

export type SectorNights = Readonly<Partial<Record<SectorId, number>>>;

interface SectorCell {
  readonly key: HexKey;
  readonly ring: number;
  readonly sector: SectorId;
}

const CLOSURE_CELLS: readonly SectorCell[] = (() => {
  const all: SectorCell[] = [];
  for (let q = -4; q <= 4; q++) {
    for (let r = -4; r <= 4; r++) {
      const k = hexKey(q, r);
      const ring = hexDistance(k);
      if (ring < 1 || ring > 4) continue;
      const sector = SECTORS[Math.floor(((hexBearing(k) + 30 + 1e-6) % 360) / 60) % 6] as SectorId;
      all.push({ key: k, ring, sector });
    }
  }
  return all;
})();

/** Fog age in nights for a cell on `ring` (`1..4`) when its sector has been closing for `n` nights. */
export function ringFogAge(ring: number, n: number): number {
  return ring === 4 ? (n > 0 ? Math.min(3.5, n + 1.5) : 0) : Math.max(0, Math.min(3.5, n - (3 - ring)));
}

/** Maps sector closure nights (`{ [sector]: nights }`) to a per-hex target age map for `HexFog`. */
export function sectorHexNights(closed: SectorNights = {}): Map<HexKey, number> {
  const out = new Map<HexKey, number>();
  for (const c of CLOSURE_CELLS) {
    const n = Math.max(0, Number(closed[c.sector]) || 0);
    const age = ringFogAge(c.ring, n);
    if (age > 0) out.set(c.key, age);
  }
  return out;
}

export interface FieldClosure {
  /** Underlying kit `HexFog` instance for `PlacePost.hexFog`. */
  readonly fog: HexFog;
  readonly uniforms: HexFogUniforms;
  readonly options: ResolvedHexFogOptions;
  /** Snapshot of closing nights per sector. */
  readonly nights: Record<SectorId, number>;
  readonly any: boolean;
  fogTop(x: number, z: number, reach?: number): number;
  pass(camera: THREE.PerspectiveCamera, depth: DepthSource): HexFogPass;
  set(closed?: SectorNights): void;
  /** Advances either `sector` or every currently closing sector by one night, animated. */
  night(sector?: SectorId | null): void;
  /** Animates any sector whose night count increases to its new count. */
  spread(closed: SectorNights): void;
  surge(key: HexKey): void;
  light(lighting: HexFogLight): void;
  update(dt: number): void;
  dispose(): void;
}

/** Creates the arena's sector-closure fog controller on top of the kit's `makeHexFog`. */
export function makeClosure(options: HexFogOptions): FieldClosure {
  const fog = makeHexFog(options);
  const nights: Record<SectorId, number> = { N: 0, NE: 0, SE: 0, S: 0, SW: 0, NW: 0 };

  function advance(list: readonly SectorId[], to: (sector: SectorId) => number): void {
    const wait = new Map<HexKey, number>();
    for (const s of list) {
      const first = nights[s] === 0;
      nights[s] = to(s);
      if (first && nights[s] >= 2) {
        // Multi-ring jump from 0: inner rings wait 2.2 s for the outer rim to gather, matching closure.js.
        for (const c of CLOSURE_CELLS) {
          if (c.sector === s && c.ring <= 3 && ringFogAge(c.ring, nights[s]) > 0) wait.set(c.key, 2.2);
        }
      }
    }
    fog.spread(sectorHexNights(nights), wait.size ? { wait } : undefined);
  }

  return {
    fog,
    uniforms: fog.uniforms,
    options: fog.options,
    get nights() {
      return { ...nights };
    },
    get any() {
      return fog.any;
    },
    fogTop: (x, z, reach = 0) => fog.fogTop(x, z, reach),
    pass: (camera, depth) => fog.pass(camera, depth),
    set(closed = {}) {
      for (const s of SECTORS) nights[s] = Math.max(0, Number(closed[s]) || 0);
      fog.set(sectorHexNights(nights));
    },
    night(sector = null) {
      advance(
        SECTORS.filter((s) => (sector ? s === sector : nights[s] > 0)),
        (s) => nights[s] + 1,
      );
    },
    spread(closed) {
      advance(
        SECTORS.filter((s) => (Number(closed[s]) || 0) > nights[s]),
        (s) => Number(closed[s]),
      );
    },
    surge: (key) => fog.surge(key),
    light: (lighting) => fog.light(lighting),
    update: (dt) => fog.update(dt),
    dispose: () => fog.dispose(),
  };
}
