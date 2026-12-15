import type * as THREE from "three";
import type { GeodesicDome } from "../../../../../stage/kit/geometry/geodesic.ts";

/** Timing and propagation settings for the dome's mirage ripple events. */
export interface DomeMirageOptions {
  readonly first?: number;
  readonly rest?: readonly [number, number];
  readonly rise?: readonly [number, number];
  readonly hold?: readonly [number, number];
  readonly fall?: readonly [number, number];
  readonly ripple?: readonly [number, number];
  readonly jitter?: number;
}

/** Ribbon width, luminance, and unevenness settings for the dome's lattice edges. */
export interface DomeLinesOptions {
  readonly core?: number;
  readonly halo?: number;
  readonly gain?: number;
  readonly glow?: number;
  readonly flash?: number;
  readonly uneven?: readonly [number, number];
}

/** Surface reflection and edge-falloff settings for the dome's translucent panes. */
export interface DomePanesOptions {
  readonly roughness?: number;
  readonly ior?: number;
  readonly reflect?: number;
  readonly clear?: number;
  readonly edge?: number;
  readonly soft?: number;
  readonly turned?: number;
  readonly flash?: number;
}

/** Configuration accepted by `makeDome`. */
export interface DomeOptions {
  readonly radius?: number;
  readonly frequency?: number;
  readonly seed?: number;
  readonly color?: THREE.ColorRepresentation;
  readonly flash?: THREE.ColorRepresentation;
  readonly mirage?: DomeMirageOptions;
  readonly lines?: DomeLinesOptions;
  readonly panes?: DomePanesOptions;
  readonly light?: { readonly intensity?: number; readonly reach?: number };
  /** True when viewed from inside the dome (culls outward-facing edges and draws back faces). */
  readonly inside?: boolean;
  /** Brass base torus tube radius (metres). */
  readonly seat?: number;
}

/** Active ripple wave propagating across cells of the geodesic lattice. */
export interface DomeEvent {
  t: number;
  cut: number;
  readonly rise: number;
  readonly hold: number;
  readonly fall: number;
  readonly cells: { readonly i: number; delay: number }[];
  span: number;
}

/** Public handle for the arena force-field dome. */
export interface Dome {
  readonly group: THREE.Group;
  readonly lattice: GeodesicDome;
  readonly light: THREE.PointLight;
  readonly glow: THREE.Color;
  readonly counts: { readonly cells: number; readonly pentagons: number; readonly edges: number; readonly nodes: number };
  readonly presence: number;
  readonly lit: number;
  auto: boolean;
  strength: number;
  summon(options?: { readonly at?: number; readonly size?: number }): DomeEvent;
  dismiss(): void;
  update(dt: number): void;
  dispose(): void;
}

/** Default settings for the arena force-field dome. */
export const DOME_DEFAULTS = {
  radius: 1.3,
  frequency: 6,
  seed: 7,
  color: "#ffc063",
  flash: "#ffd9a0",
  mirage: {
    first: 2,
    rest: [7, 15] as readonly [number, number],
    rise: [0.5, 0.9] as readonly [number, number],
    hold: [4.5, 8] as readonly [number, number],
    fall: [1.2, 2.2] as readonly [number, number],
    ripple: [0.1, 0.17] as readonly [number, number],
    jitter: 0.5,
  },
  lines: { core: 0.0009, halo: 0.01, gain: 0.78, glow: 0.06, flash: 0.4, uneven: [0.22, 1.5] as readonly [number, number] },
  panes: { roughness: 0.08, ior: 1.6, reflect: 0.5, clear: 0.004, edge: 0.16, soft: 7, turned: 0.14, flash: 0.1 },
  light: { intensity: 1.1, reach: 4.5 },
  inside: false,
  seat: 0.007,
};

/** Fully resolved dome options with all defaults merged. */
export interface ResolvedDomeOptions {
  readonly radius: number;
  readonly frequency: number;
  readonly seed: number;
  readonly color: THREE.ColorRepresentation;
  readonly flash: THREE.ColorRepresentation;
  readonly mirage: {
    readonly first: number;
    readonly rest: readonly [number, number];
    readonly rise: readonly [number, number];
    readonly hold: readonly [number, number];
    readonly fall: readonly [number, number];
    readonly ripple: readonly [number, number];
    readonly jitter: number;
  };
  readonly lines: {
    readonly core: number;
    readonly halo: number;
    readonly gain: number;
    readonly glow: number;
    readonly flash: number;
    readonly uneven: readonly [number, number];
  };
  readonly panes: {
    readonly roughness: number;
    readonly ior: number;
    readonly reflect: number;
    readonly clear: number;
    readonly edge: number;
    readonly soft: number;
    readonly turned: number;
    readonly flash: number;
  };
  readonly light: { readonly intensity: number; readonly reach: number };
  readonly inside: boolean;
  readonly seat: number;
}
