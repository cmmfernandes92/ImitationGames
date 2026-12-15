import type * as THREE from "three";
import type { Facets } from "../../../../stage/kit/facets.ts";

/** Named behavioural actions supported by a tracker jacker wasp. */
export type TrackerJackerAction = "perch" | "hover" | "dive";

/** Mutable eased pose weights blended between tracker jacker actions. */
export interface ActionPose {
  fly: number;
  lift: number;
  pitch: number;
  spread: number;
  beat: number;
  curl: number;
  glow: number;
}

/** Procedural pose targets eased between when changing tracker jacker actions. */
export const TRACKER_JACKER_ACTIONS: Readonly<Record<TrackerJackerAction, Readonly<ActionPose>>> = {
  perch: { fly: 0, lift: 0, pitch: 0, spread: 0, beat: 0, curl: 0, glow: 1 },
  hover: { fly: 1, lift: 0.55, pitch: 0.1, spread: 1, beat: 1, curl: 0.12, glow: 1.3 },
  dive: { fly: 1, lift: 0.42, pitch: 0.85, spread: 0.5, beat: 0.55, curl: -0.1, glow: 2 },
};

/** Optional palette overrides for a tracker jacker wasp. */
export interface TrackerJackerColors {
  readonly stone?: THREE.ColorRepresentation;
  readonly gold?: THREE.ColorRepresentation;
  readonly eyes?: THREE.ColorRepresentation;
  readonly wing?: THREE.ColorRepresentation;
}

/** Configuration options for `makeTrackerJacker`. */
export interface TrackerJackerOptions {
  /** Body length from jaws to sting tip in metres. */
  readonly size?: number;
  readonly seed?: number;
  readonly action?: TrackerJackerAction;
  /** True when always flying (no ground contact; caller positions the group). */
  readonly airborne?: boolean;
  readonly colors?: TrackerJackerColors;
}

/** Articulated tracker jacker prop with action transitions and per-frame animation. */
export interface TrackerJacker {
  readonly group: THREE.Group;
  readonly size: THREE.Vector3;
  readonly mount: "table" | "wall";
  readonly actions: readonly TrackerJackerAction[];
  readonly action: TrackerJackerAction;
  play(name: TrackerJackerAction): TrackerJackerAction;
  act(): TrackerJackerAction;
  update(dt: number): void;
  dispose(): void;
}

/** Configuration options for `makeSwarm`. */
export interface SwarmOptions {
  readonly count?: number;
  /** Individual wasp length in metres. */
  readonly size?: number;
  /** Loop spread radius in metres. */
  readonly spread?: number;
  readonly seed?: number;
}

/** Orbiting swarm of airborne tracker jackers. */
export interface TrackerJackerSwarm {
  readonly group: THREE.Group;
  readonly wasps: readonly TrackerJacker[];
  readonly mount: "air";
  readonly size: THREE.Vector3;
  update(dt: number): void;
  dispose(): void;
}

/** Per-instance palette and materials owned by a tracker jacker wasp. */
export interface JackerMaterials {
  readonly STONE: THREE.Color;
  readonly GOLD: THREE.Color;
  readonly DEEP: THREE.Color;
  readonly WHITE: THREE.Color;
  readonly eyeColor: THREE.Color;
  readonly mat: THREE.MeshStandardMaterial;
  readonly goldMat: THREE.MeshStandardMaterial;
  readonly eyeMat: THREE.MeshBasicMaterial;
  readonly veinMat: THREE.MeshStandardMaterial;
  readonly wingMat: THREE.MeshStandardMaterial;
  readonly ghostMat: THREE.MeshStandardMaterial;
  readonly ghostVeins: THREE.MeshStandardMaterial;
  readonly all: readonly THREE.Material[];
}

/** Helper callback that constructs one named faceted piece under `parent`. */
export type PieceBuilder = (
  name: string,
  parent: THREE.Object3D,
  at: THREE.Vector3,
  build: (F: Facets, G: Facets) => void,
  material?: THREE.Material,
  wear?: number,
) => THREE.Group;

/** Articulated fore or hind wing rig with motion-blur ghost blade. */
export interface WingRig {
  readonly name: "fore" | "hind";
  readonly lag: number;
  readonly sweepBack: THREE.Group;
  readonly real: { readonly flap: THREE.Group; readonly twist: THREE.Group };
  readonly ghost: { readonly flap: THREE.Group; readonly twist: THREE.Group };
}

/** Articulated two-bone IK leg rig. */
export interface LegRig {
  readonly hip: THREE.Vector3;
  readonly foot: THREE.Vector3;
  readonly tuck: THREE.Vector3;
  readonly a: number;
  readonly b: number;
  readonly side: number;
  readonly sway: number;
  readonly thigh: THREE.Group;
  readonly shin: THREE.Group;
  readonly toe: THREE.Group;
}

/** Articulated body parts returned by `buildBody`. */
export interface BodyRig {
  readonly head: THREE.Group;
  readonly feelers: readonly THREE.Group[];
  readonly rings: readonly THREE.Group[];
  readonly sting: THREE.Group;
}
