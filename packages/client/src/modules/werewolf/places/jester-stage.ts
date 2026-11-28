import type { CourtSource } from "../../../stage/kit/court/layout.ts";
import type { PropMaker } from "../../../stage/kit/prop.ts";
import { makeJesterMask, type JesterMaskOptions } from "../props/jester-mask.ts";

/* ------------------------------------------------------------------ *
 * The jester's stage: a round dais under the moon, a tower of stone
 * behind it with the mask hung on it, slabs leaning in from either
 * side, three fires. The jester floats over its stand at the middle.
 *
 * All of it is a layout for the court kit (stage/kit/court): to move a
 * slab or a fire, change a number here.
 * ------------------------------------------------------------------ */

/** The props this layout names, and who makes each. */
export const JESTER_STAGE_PROPS: Readonly<Record<string, PropMaker>> = {
  "jester-mask": (entry) => makeJesterMask(entry as JesterMaskOptions),
};

export const JESTER_STAGE: CourtSource = {
  name: "jester",
  title: "The Jester's Stage",
  seed: 23,
  court: { radius: 13 },
  pieces: [
    { id: "dais", type: "dais", sides: 16, tiers: [{ radius: 4.4, height: 0.3 }, { radius: 3.3, height: 0.3 }] },
    { id: "steps-low", type: "steps", radius: 4.4, facets: [1, 3], tread: 0.55 },
    { id: "steps-high", type: "steps", on: "dais", level: 0, radius: 3.3, facets: [1, 2], tread: 0.45 },

    {
      id: "tower", type: "pier", at: [0, -2.75], width: 2.5, height: 12, depth: 1.3,
      props: [{ id: "mask", type: "jester-mask", face: [0, 3.75], size: 2.0, light: { at: [0, -1.5, 1.5], color: "#ffa860", intensity: 5 } }],
    },
    { id: "rib-left", type: "pier", at: [-1.72, -2.5], width: 0.8, height: 12, depth: 1.4 },
    { id: "rib-right", type: "pier", at: [1.72, -2.5], width: 0.8, height: 12, depth: 1.4 },

    { id: "buttress-left", type: "buttress", at: [-3.3, -2.2], width: 2.6, low: 2.0, high: 4.7, lean: "right", niche: { at: 0.8, base: 1.0, width: 0.6, height: 1.45 } },
    { id: "buttress-right", type: "buttress", at: [3.2, -2.2], width: 2.4, low: 1.9, high: 4.0, lean: "left", niche: { at: -0.7, base: 1.0, width: 0.6, height: 1.3 } },

    { id: "brace-left", type: "frame", at: [-3.5, -3.7], path: [[0, 0], [0, 6.0], [0.9, 7.2], [0.9, 12]], width: 0.65, depth: 0.8 },
    { id: "brace-right", type: "frame", at: [2.25, -3.3], path: [[0, 0], [0, 4.3], [0.95, 5.7], [0.95, 12]], width: 0.7, depth: 0.8 },
    { id: "pylon-left", type: "frame", at: [-6.3, -0.4], rot: 14, path: [[0, 0], [0, 5.0], [2.9, 7.8], [2.9, 12]], width: 1.1, depth: 1.0 },
    { id: "pylon-right", type: "frame", at: [6.5, -0.2], rot: -12, path: [[0, 0], [0, 5.3], [-1.3, 6.5], [-1.3, 12]], width: 1.0, depth: 1.0 },
    { id: "pylon-right-foot", type: "block", at: [6.5, 0.65], rot: -12, width: 1.3, height: 1.7, depth: 0.9 },

    { id: "fire-left", type: "brazier", on: "dais", at: [-2.5, -1.2] },
    { id: "fire-right", type: "brazier", on: "dais", at: [2.5, -1.2] },
    { id: "fire-front", type: "brazier", on: "dais", level: 0, at: [-3.7, 1.0], width: 0.6, height: 1.05 },
  ],
  resident: { on: "dais", at: [0, 0.3] },
  emblem: "mask",
  light: { moon: { intensity: 1.0 }, fire: { intensity: 22 } },
  materials: {
    cobble: { tint: [104, 84, 64], cells: 16, tile: 1.5, bump: 1.8, spread: 0.16 },
    floor: { tint: [44, 40, 38], rough: 0.8 },
  },
  camera: { home: { position: [0.2, 1.3, 8.8], target: [0, 2.25, 0] } },
};
