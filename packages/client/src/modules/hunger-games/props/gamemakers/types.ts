import type * as THREE from "three";
import type { Board } from "../../board.ts";
import type { TrackerJackerSwarm } from "../tracker-jacker.ts";

/** Options controlling holographic muttation deployments on the Gamemakers' table. */
export interface GamemakersMuttsOptions {
  readonly size?: number;
  readonly height?: number;
  readonly swarm?: { readonly count?: number; readonly size?: number; readonly spread?: number; readonly hover?: number };
  readonly times?: readonly [number, number, number];
}

/** Options controlling hex-closure cages and tabletop fog. */
export interface GamemakersFogOptions {
  readonly color?: THREE.ColorRepresentation;
  readonly height?: number;
  readonly opacity?: number;
  readonly edge?: number;
  readonly rise?: number;
  readonly times?: readonly [number, number, number];
  readonly stagger?: number;
}

/** Configuration options for `makeGamemakers`. */
export interface GamemakersOptions {
  readonly board: Board;
  /** Hex circumradius on the table (metres). */
  readonly size: number;
  readonly gap?: number;
  /** Table tiles' top height y (metres). */
  readonly ground: number;
  readonly seed?: number;
  readonly light?: THREE.ColorRepresentation;
  readonly gain?: number;
  readonly mutts?: GamemakersMuttsOptions;
  readonly fog?: GamemakersFogOptions;
}

/** Live controller for Gamemakers' muttation deployments and hex closures. */
export interface Gamemakers {
  readonly group: THREE.Group;
  readonly closed: Set<string>;
  readonly swarms: string[];
  readonly busy: boolean;
  /** Deploy holographic muttations to `hex` (queued if one is already descending). */
  mutts(hex: string): void;
  /** Snap active muttation swarms to `keys` with no animation. */
  setMutts(keys: readonly string[]): void;
  /** Dismiss muttations from `hex`, or all hexes when omitted. */
  clearMutts(hex?: string | null): void;
  /** Animate light cages and violet fog closing `keys`. */
  close(keys: readonly string[]): void;
  /** Snap closed hexes to `keys` with no animation. */
  setClosed(keys: readonly string[]): void;
  update(dt: number): void;
  dispose(): void;
}

/** Default visual parameters for Gamemakers' table effects. */
export const GAMEMAKERS_DEFAULTS = {
  light: "#bfe2ff",
  gain: 1.7,
  mutts: {
    size: 0.26,
    height: 0.44,
    swarm: { count: 3, size: 0.05, spread: 0.085, hover: 0.105 },
    times: [1.5, 1.4, 1.0] as readonly [number, number, number],
  },
  fog: {
    color: "#8a5fd0",
    height: 0.012,
    opacity: 0.24,
    edge: 0.55,
    rise: 0.13,
    times: [1.5, 1.0, 1.8] as readonly [number, number, number],
    stagger: 0.18,
  },
} as const;

/** Resolved muttation deployment parameters with defaults applied. */
export interface ResolvedMuttsConfig {
  readonly size: number;
  readonly height: number;
  readonly swarm: { readonly count: number; readonly size: number; readonly spread: number; readonly hover: number };
  readonly times: readonly [number, number, number];
}

/** Resolved hex-closure fog parameters with defaults applied. */
export interface ResolvedFogConfig {
  readonly color: THREE.ColorRepresentation;
  readonly height: number;
  readonly opacity: number;
  readonly edge: number;
  readonly rise: number;
  readonly times: readonly [number, number, number];
  readonly stagger: number;
}

/** Shared hex geometries owned by a Gamemakers instance. */
export interface GamemakersGeometries {
  readonly apothem: number;
  readonly tileGeo: THREE.BufferGeometry;
  readonly cageGeo: THREE.BufferGeometry;
  readonly barsGeo: THREE.BufferGeometry;
  readonly outlineGeo: THREE.BufferGeometry;
}

/** Shared scene context passed to Gamemakers mutts and closure layers. */
export interface GamemakersContext {
  readonly board: Board;
  readonly ground: number;
  readonly seed: number;
  readonly group: THREE.Group;
  readonly time: { value: number };
  readonly light: THREE.Color;
  readonly violet: THREE.Color;
  readonly geos: GamemakersGeometries;
  keep<T extends { dispose(): void }>(x: T): T;
  centre(k: string, y?: number): THREE.Vector3;
}

/** Active holographic muttation swarm tracked on one hex. */
export interface SwarmEntry {
  readonly swarm: TrackerJackerSwarm;
  readonly material: THREE.ShaderMaterial;
  readonly ring: THREE.LineLoop;
  readonly ringMat: THREE.LineBasicMaterial;
  readonly rim: THREE.Mesh;
  readonly rimMat: THREE.ShaderMaterial;
  show: number;
  mark: number | undefined;
  leaving: boolean;
}

/** Closure cage and tabletop fog tracked for one hex. */
export interface CellEntry {
  readonly fog: readonly THREE.Mesh[];
  readonly fogMat: THREE.ShaderMaterial;
  readonly cage: THREE.Mesh;
  readonly cageMat: THREE.ShaderMaterial;
  readonly bars: THREE.LineSegments;
  readonly barsMat: THREE.LineBasicMaterial;
  t: number | null;
  wait: number;
}
