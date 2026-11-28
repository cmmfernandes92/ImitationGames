import type * as THREE from "three";
import type { Triple } from "../builder.ts";
import type { Materials } from "../materials.ts";

/* ------------------------------------------------------------------ *
 * Instruments: the thing a house's resident works at, standing on a
 * surface. The kit knows none of them: whoever builds a house hands it
 * the makers, by the type names its layout uses. Each maker gets the
 * layout's options and what the room knows, and returns this.
 * ------------------------------------------------------------------ */

export interface Instrument {
  /** Place it by its foot. */
  readonly group: THREE.Object3D;
  /** At its heart: what shots and the gaze aim at. */
  readonly focus: THREE.Object3D;
  /** 0..1 target: how awake it is; it eases there itself. */
  glow: number;
  /** The eased glow, for whatever follows it (the air). */
  readonly level: number;
  /** Its glow in the air, if it glows. */
  readonly air?: { readonly color: Triple; readonly radius: number };
  /** How long it is, in metres, if it is long: its shot stands further back. */
  readonly span?: number;
  /** Turn it to suit whoever sits at `from`. */
  face?(from: THREE.Vector3): void;
  /** `fire`: the hearth's flicker, around 1. */
  update(dt: number, room: { readonly fire: number }): void;
  dispose?(): void;
}

/** What the room tells an instrument about itself (points are in world space). */
export interface InstrumentRoom {
  /** A tiling 3D noise volume. */
  readonly noise: THREE.Data3DTexture;
  readonly window: THREE.Vector3;
  readonly fire: THREE.Vector3 | undefined;
  readonly lamp: THREE.Vector3 | undefined;
  readonly materials: Materials;
}

/** A layout's `instrument`, with the kind's defaults laid under it. */
export interface InstrumentOptions {
  readonly type: string;
  /** The id of the furniture it stands on. */
  readonly on: string;
  /** Where on that surface, from its middle. */
  readonly offset: readonly [number, number];
  /** Degrees about the vertical. */
  readonly turn?: number;
  /** How awake it is when nobody works at it. */
  readonly idle: number;
  /** How the resident's eyes turn when it works. */
  readonly acting: { readonly eyes: { readonly color: string; readonly core: string; readonly light: string } };
  readonly [option: string]: unknown;
}

export interface InstrumentKind {
  readonly defaults: Readonly<Record<string, unknown>>;
  make(o: InstrumentOptions, room: InstrumentRoom): Instrument;
}
