import type * as THREE from "three";
import type { SectorId } from "@ig/hunger-games/contract";
import type { HourLight } from "../../../../../stage/kit/land/air-light.ts";
import type { PolishedFloorOptions } from "../../../../../stage/kit/surfaces/polished-floor.ts";
import type { HexRole } from "../../../board/geometry.ts";

/**
 * Shared types for six-hex arena sector builders.
 */

export interface SectorHexInput {
  readonly key: string;
  readonly role: HexRole;
  readonly centre: readonly [number, number];
}

export interface SectorEnv {
  readonly id: SectorId;
  readonly axis: number;
  readonly size: number;
  readonly seed: number;
  readonly biome: Readonly<Record<string, unknown>>;
  readonly hexes: readonly SectorHexInput[];
  readonly neighbours?: { readonly cw: string; readonly ccw: string };
  readonly paving: PolishedFloorOptions;
  /** Smooth leaf/litter edges with MSAA alpha-to-coverage (default true). */
  readonly alphaToCoverage?: boolean;
}

export interface SectorLayers {
  readonly ground: THREE.Object3D | null;
  readonly major: THREE.Group | null;
  readonly minor: THREE.Group | null;
  readonly fx: THREE.Group | null;
}

export interface SectorHexEntry {
  readonly layers: SectorLayers;
}

export interface SectorHour extends HourLight {
  readonly sun: HourLight["sun"] & { readonly elevation: number; readonly azimuth: number };
  readonly env: number;
  readonly lamps: number;
  readonly glint?: number;
}

export interface SectorTimeContext {
  readonly toSun: THREE.Vector3;
}

export interface SectorUpdate {
  readonly dt: number;
  readonly t?: number;
}

export interface Sector {
  readonly name: string;
  readonly group: THREE.Group;
  heightAt(x: number, z: number): number;
  readonly hexes: ReadonlyMap<string, SectorHexEntry>;
  /** Marks which arena-numbered slots of `key` are occupied by orbs. */
  setTaken(key: string, slots: readonly number[]): void;
  setTime(hour: SectorHour, ctx: SectorTimeContext): void;
  update(step: SectorUpdate): void;
  dispose(): void;
}
