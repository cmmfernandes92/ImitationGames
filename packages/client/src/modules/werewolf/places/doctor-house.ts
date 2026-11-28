import type { HouseSource } from "../../../stage/kit/room/layout.ts";
import type { PropMaker } from "../../../stage/kit/prop.ts";
import { makeApothecary, makeBandages, type ToolOptions } from "../props/doctor-tools.ts";

/* ------------------------------------------------------------------ *
 * The doctor's house: a wider, lower-lit room with the moon in its
 * left window, a workbench of bottles under drying herbs, and the
 * doctor floating before a mortar that glows green when it works.
 *
 * All of it is a layout for the room kit (stage/kit/room): to move the
 * bench or the window, change a number here.
 * ------------------------------------------------------------------ */

/** The props this layout names, and who makes each. */
export const DOCTOR_HOUSE_PROPS: Readonly<Record<string, PropMaker>> = {
  apothecary: (entry) => makeApothecary(entry as ToolOptions),
  bandages: (entry) => makeBandages(entry as ToolOptions),
};

export const DOCTOR_HOUSE: HouseSource = {
  name: "doctor",
  title: "The Doctor's Watch",
  seed: 23,
  shell: {
    x: [-4.5, 4.5],
    z: [-3, 3.6],
    ribs: [-3.6, 0.3, 3.4],
    corbels: ["back", "front", "left"],
  },
  openings: [
    { id: "window", type: "window", wall: "left", u: 3.3 },
    { id: "fire", type: "fireplace", wall: "back", u: 3.0 },
    { id: "door", type: "door", wall: "right", u: 4.8 },
  ],
  furniture: [
    {
      id: "workbench", type: "bench", wall: "front", u: 6.2,
      props: [
        { type: "apothecary", at: [-0.38, 0.0], size: 0.42, turn: 8 },
        { type: "books", at: [0.4, 0.02] },
        { type: "candle", at: [0.8, -0.1] },
      ],
    },
    { id: "herbs", type: "rack", wall: "front", u: 6.2 },
    { id: "bed", type: "bed", wall: "front", u: 2.65, head: "left", stool: false },
    { id: "shelf", type: "shelf", wall: "front", u: 2.65, candle: false },
    { id: "chest", type: "chest", wall: "back", u: 6.4, props: [{ type: "bowl", at: [-0.15, 0] }] },
    { id: "lantern", type: "lantern", on: "window", side: "right" },
    { id: "table", type: "table", at: [-0.8, 1.85], props: [{ type: "bandages", at: [0.2, -0.22], size: 0.2, turn: 35 }] },
  ],
  resident: { at: [-1.55, 0.7] },
  instrument: {
    type: "mortar", on: "table", offset: [-0.04, 0.04], turn: 96,
    acting: { eyes: { color: "#8dffb8", core: "#f0fff4", light: "#6de0a0" } },
  },
  materials: {
    blanket: { color: "#33402f", weave: "#5a6a50" },
    slab: { tint: [64, 68, 64] },
  },
};
