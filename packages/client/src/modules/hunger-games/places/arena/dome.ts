import { geodesicDome } from "../../../../stage/kit/geometry/geodesic.ts";
import { rng } from "../../../../stage/kit/rng.ts";
import { createDomeMirage } from "./dome/mirage.ts";
import { buildDomeStructure } from "./dome/structure.ts";
import {
  DOME_DEFAULTS,
  type Dome,
  type DomeEvent,
  type DomeLinesOptions,
  type DomeMirageOptions,
  type DomeOptions,
  type DomePanesOptions,
  type ResolvedDomeOptions,
} from "./dome/types.ts";

/**
 * The arena's force-field dome: Goldberg geodesic lattice of additive glowing ribbons and reflective clear panes
 * driven by a 1-row cell-state DataTexture that ripples in and out like a mirage, seated on a brass torus ring.
 */

export { DOME_DEFAULTS };
export type { Dome, DomeEvent, DomeLinesOptions, DomeMirageOptions, DomeOptions, DomePanesOptions };

/** Builds the arena's translucent geodesic force-field dome. */
export function makeDome(options: DomeOptions = {}): Dome {
  const O: ResolvedDomeOptions = {
    ...DOME_DEFAULTS,
    ...options,
    mirage: { ...DOME_DEFAULTS.mirage, ...options.mirage },
    lines: { ...DOME_DEFAULTS.lines, ...options.lines },
    panes: { ...DOME_DEFAULTS.panes, ...options.panes },
    light: { ...DOME_DEFAULTS.light, ...options.light },
  };
  const r = rng(O.seed);
  const lattice = geodesicDome(O.frequency);
  const { nodes, edges, cells } = lattice;
  const N = cells.length;

  const structure = buildDomeStructure(lattice, O);
  const mirage = createDomeMirage(structure, O, N, r);

  return {
    group: structure.group,
    lattice,
    light: structure.light,
    glow: structure.glow,
    counts: { cells: N, pentagons: cells.filter((c) => c.sides === 5).length, edges: edges.length, nodes: nodes.length },
    get presence() { return mirage.presence; },
    get lit() { return mirage.lit; },
    get auto() { return mirage.auto; },
    set auto(on: boolean) { mirage.auto = on; },
    get strength() { return structure.shared.uStrength.value; },
    set strength(v: number) { structure.shared.uStrength.value = v; },
    summon: mirage.summon,
    dismiss: mirage.dismiss,
    update: mirage.update,
    dispose: structure.dispose,
  };
}
