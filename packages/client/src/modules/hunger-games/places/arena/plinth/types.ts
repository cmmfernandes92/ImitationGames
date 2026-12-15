import type * as THREE from "three";
import { MIRROR_DEFAULTS, type LocalMirror, type LocalMirrorOptions } from "../../../../../stage/kit/surfaces/local-mirror.ts";
import type { CrazedOptions } from "../../../../../stage/kit/textures.ts";

/** 2D ground point `[x, z]` in metres relative to the plinth centre. */
export type PlinthPoint = readonly [number, number];

/** Bevelled gold edge trim configuration for the plinth slab. */
export interface PlinthTrimOptions {
  readonly width?: number;
  readonly color?: THREE.ColorRepresentation;
  readonly roughness?: number;
  readonly glow?: number;
}

/** Local planar mirror settings for objects standing on the plinth. */
export interface PlinthMirrorOptions extends LocalMirrorOptions {
  /** Mipmap LOD bias for the standing reflection (0 = sharp). */
  readonly blur?: number;
  /** Maximum mirrored pixel radiance. */
  readonly clamp?: number;
  /** Camera distance range `[near, gone]` in metres over which the mirror fades out. */
  readonly far?: readonly [number, number];
}

/** Configuration accepted by `makePlinth`. */
export interface PlinthOptions {
  /** Convex polygon footprint `[[x, z], …]` about `centre` (metres). */
  readonly outline?: readonly PlinthPoint[] | null;
  readonly centre?: readonly [number, number];
  /** Ground elevation y (metres). */
  readonly y?: number;
  /** Slab top height above `y` (metres). */
  readonly rise?: number;
  /** Side skirt depth below `y` (metres). */
  readonly foot?: number;
  readonly seed?: number;
  readonly trim?: PlinthTrimOptions | null;
  readonly stone?: CrazedOptions;
  /** Metres per repeat of the stone map. */
  readonly figure?: number;
  readonly clouds?: { readonly tile?: number; readonly gain?: number };
  readonly cracks?: {
    readonly tile?: number;
    readonly width?: number;
    readonly color?: readonly [number, number, number];
    readonly bleed?: number;
    readonly matt?: number;
  };
  readonly roughness?: number;
  readonly env?: { readonly diffuse?: number };
  readonly polish?: number;
  readonly f0?: number;
  readonly sky?: number;
  readonly colour?: number;
  readonly skyline?: readonly [number, number];
  readonly land?: readonly [number, number, number];
  readonly glare?: { readonly hold?: number; readonly soft?: number };
  readonly mirror?: PlinthMirrorOptions | null;
}

/** Public handle for the Cornucopia marble plinth slab. */
export interface Plinth {
  readonly group: THREE.Group;
  readonly top: THREE.Mesh;
  readonly material: THREE.MeshStandardMaterial;
  readonly uniforms: Record<string, THREE.IUniform>;
  readonly mirror: LocalMirror | null;
  /** Slab top elevation y (metres). */
  readonly height: number;
  /** Returns slab top height inside the inner polygon, or ground `y` outside. */
  heightAt(x: number, z: number): number;
  /** Adjusts sky reflection strength to compensate for the scene's `environmentIntensity`. */
  setSky(env: number): void;
  dispose(): void;
}

/** Default settings for the Cornucopia marble plinth. */
export const PLINTH_DEFAULTS = {
  outline: null as readonly PlinthPoint[] | null,
  centre: [0, 0] as readonly [number, number],
  y: 0,
  rise: 0.07,
  foot: 0.03,
  seed: 23,
  trim: { width: 0.022, color: "#c9983c", roughness: 0.6, glow: 0.3 },
  stone: {} as CrazedOptions,
  figure: 3.4,
  clouds: { tile: 12.7, gain: 0.5 },
  cracks: { tile: 9.2, width: 0.012, color: [196, 98, 76] as readonly [number, number, number], bleed: 3, matt: 0.5 },
  roughness: 0.1,
  env: { diffuse: 0.8 },
  polish: 1,
  f0: 0.14,
  sky: 0.3,
  colour: 0.35,
  skyline: [0.2, 0.7] as readonly [number, number],
  land: [0.36, 0.3, 0.24] as readonly [number, number, number],
  glare: { hold: 0.5, soft: 0.06 },
  mirror: { ...MIRROR_DEFAULTS, blur: 0.7, clamp: 6, far: [26, 38] as readonly [number, number] },
};

/** Fully resolved plinth options with nullable trim and mirror preserved. */
export interface ResolvedPlinthOptions {
  readonly outline: readonly PlinthPoint[] | null;
  readonly centre: readonly [number, number];
  readonly y: number;
  readonly rise: number;
  readonly foot: number;
  readonly seed: number;
  readonly trim: {
    readonly width: number;
    readonly color: THREE.ColorRepresentation;
    readonly roughness: number;
    readonly glow: number;
  } | null;
  readonly stone: CrazedOptions;
  readonly figure: number;
  readonly clouds: { readonly tile: number; readonly gain: number };
  readonly cracks: {
    readonly tile: number;
    readonly width: number;
    readonly color: readonly [number, number, number];
    readonly bleed: number;
    readonly matt: number;
  };
  readonly roughness: number;
  readonly env: { readonly diffuse: number };
  readonly polish: number;
  readonly f0: number;
  readonly sky: number;
  readonly colour: number;
  readonly skyline: readonly [number, number];
  readonly land: readonly [number, number, number];
  readonly glare: { readonly hold: number; readonly soft: number };
  readonly mirror: {
    readonly y: number;
    readonly scale: number;
    readonly cap: number;
    readonly samples: number;
    readonly layer: number;
    readonly blur: number;
    readonly clamp: number;
    readonly far: readonly [number, number];
  } | null;
}
