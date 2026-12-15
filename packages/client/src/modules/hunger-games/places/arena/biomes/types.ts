import type * as THREE from "three";
import type { HourLight } from "../../../../../stage/kit/land/air-light.ts";
import type { PolishedFloor, PolishedFloorOptions } from "../../../../../stage/kit/surfaces/polished-floor.ts";

/** Shared contract for single-hex arena biomes (`paved`, `lagoon`, `mountains`, `forest`). */

export interface BiomeHour extends HourLight {
  readonly lamps: number;
  readonly sun: {
    readonly azimuth: number;
    readonly elevation: number;
    readonly color: THREE.ColorRepresentation;
    readonly intensity: number;
    readonly size?: number;
  };
  readonly hemi: {
    readonly sky: THREE.ColorRepresentation;
    readonly ground: THREE.ColorRepresentation;
    readonly intensity: number;
  };
  readonly sky: {
    readonly zenith?: THREE.ColorRepresentation;
    readonly horizon?: THREE.ColorRepresentation;
    readonly ground?: THREE.ColorRepresentation;
    readonly gain?: number;
    readonly glow?: number;
    readonly stars?: number;
  };
  readonly env: number;
}

export interface BiomeEnv {
  /** Hex circumradius, metres. */
  readonly size: number;
  readonly seed: number;
  readonly options: { readonly kind: string; readonly [key: string]: unknown };
  readonly hex?: { readonly paving?: PolishedFloorOptions };
  readonly alphaToCoverage?: boolean;
}

export interface Biome {
  readonly name: string;
  readonly terrain: "water" | "forest" | "rocks" | "cornucopia";
  readonly group: THREE.Group;
  readonly floor?: PolishedFloor;
  /** Standing surface elevation at `(x, z)` in metres (ground or water surface). */
  heightAt(x: number, z: number): number;
  /** Shadow reach beyond the hex centre in metres (0: within the hex). */
  readonly reach: number;
  /** True when the land dips below y = 0. */
  readonly sunken: boolean;
  /** Optional surround ground material matching the biome's edge. */
  readonly surround: THREE.Material | null;
  setTaken(slots: readonly number[]): void;
  setTime(hour: BiomeHour, light: { readonly toSun: THREE.Vector3 }): void;
  update(frame: { readonly dt: number; readonly time?: number; readonly camera?: THREE.Camera }): void;
  dispose(): void;
}
