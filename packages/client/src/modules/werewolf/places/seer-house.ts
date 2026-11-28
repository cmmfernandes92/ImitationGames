import type { HouseSource } from "../../../stage/kit/room/layout.ts";

/* ------------------------------------------------------------------ *
 * The seer's house: a stone room with the moon in its back window, a
 * fire to the right, and the seer floating before a crystal ball on an
 * eight-sided table.
 *
 * All of it is a layout for the room kit (stage/kit/room): to move the
 * bed or the window, change a number here.
 * ------------------------------------------------------------------ */

export const SEER_HOUSE: HouseSource = {
  name: "seer",
  title: "The Seer's Vigil",
  seed: 11,
  shell: {
    x: [-4, 4],
    z: [-4, 5],
    height: 3.9,
    wall: 1.0,
    ribs: [-3.1, 0.6, 3.6],
    purlins: [-1.9, 2.1],
    cladding: { left: { depth: [0.04, 0.12] } },
  },
  openings: [
    { id: "window", type: "window", wall: "back", u: 4.7 },
    { id: "fire", type: "fireplace", wall: "right", u: 2.8 },
    { id: "door", type: "door", wall: "front", u: 6.4 },
    { id: "niche-1", type: "niche", wall: "left", u: 5.38 },
    { id: "niche-2", type: "niche", wall: "left", u: 6.38 },
  ],
  furniture: [
    { id: "bed", type: "bed", wall: "left", u: 6.6, head: "right" },
    { id: "shelf", type: "shelf", wall: "left", u: 7.1 },
    { id: "cloak", type: "peg", wall: "left", u: 5.85 },
    { id: "lantern", type: "lantern", on: "window", side: "left" },
    { id: "table", type: "table", at: [-0.85, -0.3], props: [{ type: "books", at: [-0.2, 0.22] }] },
  ],
  resident: { at: [0.3, -1.05] },
  instrument: { type: "crystal-ball", on: "table", offset: [0.08, -0.02] },
  light: {
    moon: { window: "window", target: [0.2, 0, -1.2] },
    env: { from: [0, 1.2, 0] },
  },
};
