import * as THREE from "three";
import { DOME_DEFAULTS, makeDome, type Dome, type DomeEvent, type DomeOptions } from "../dome.ts";

/** Full-size arena force-field dome built on the same geodesic lattice as the tabletop dome, viewed from inside. */

export interface ScreenOptions extends DomeOptions {
  /** Dome hemisphere radius in metres. */
  readonly radius: number;
}

export interface Screen {
  readonly dome: Dome;
  readonly group: THREE.Group;
  /** Lights a share of the dome starting at the cell nearest `toward` (or random if null). */
  light(options?: { readonly toward?: THREE.Vector3 | null; readonly share?: number }): DomeEvent;
  update(dt: number): void;
  dispose(): void;
}

/** Builds the full-size arena dome screen scaled from `DOME_DEFAULTS`. */
export function makeScreen(options: ScreenOptions): Screen {
  const D = DOME_DEFAULTS;
  const R = options.radius;
  const k = R / D.radius;
  const dome = makeDome({
    ...options,
    inside: true,
    seat: Math.min(0.14, 0.0026 * R),
    lines: { ...D.lines, core: D.lines.core * k * 0.8, halo: D.lines.halo * k * 0.75, gain: 1.7, ...options.lines },
    panes: { ...D.panes, reflect: 0.1, edge: 0.2, ...options.panes },
    light: { intensity: 0, reach: 1 },
    mirage: { ...D.mirage, rest: [14, 30], rise: [0.9, 1.6], hold: [7, 11], fall: [1.8, 3], ripple: [0.22, 0.3], ...options.mirage },
  });
  const cells = dome.lattice.cells;
  const dir = new THREE.Vector3();
  return {
    dome,
    group: dome.group,
    light({ toward = null, share = 0.34 } = {}) {
      let at: number | undefined;
      if (toward) {
        let best = -Infinity;
        cells.forEach((c, i) => {
          const d = dir.set(c.centre[0], c.centre[1], c.centre[2]).dot(toward);
          if (d > best) {
            best = d;
            at = i;
          }
        });
      }
      return dome.summon({ ...(at !== undefined && { at }), size: Math.max(1, Math.round(cells.length * share)) });
    },
    update: (dt) => dome.update(dt),
    dispose: () => dome.dispose(),
  };
}
