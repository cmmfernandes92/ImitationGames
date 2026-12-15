import type { Vector3Tuple } from 'three';
import { ORB_HEIGHT } from '../space/layout.ts';

/** Where the camera is and what it looks at, at one moment. */
export interface Framing {
  position: Vector3Tuple;
  target: Vector3Tuple;
}

/** How a shot is focused. The focus is always on the agent, over the middle of the ring. */
export interface ShotFocus {
  /** Depth either side of the agent that stays sharp (metres). */
  range: number;
  /** 0..1: how blurred the far and the near get. */
  strength: number;
}

/** A named camera shot. Its framing is a function of scene time, so a still of it can be shot again. */
export interface Shot {
  /** Vertical field of view in degrees. */
  fov: number;
  at(time: number): Framing;
  /** Its depth of field. Without one, the post stack's own setting holds (deep: for shots of the whole space). */
  focus?: ShotFocus;
}

/** A framing that breathes: the camera sways a little about a fixed position, as if hand-held on a slow day. */
function swaying(position: Vector3Tuple, target: Vector3Tuple, amount: number): (time: number) => Framing {
  return (time) => ({
    position: [
      position[0] + Math.sin(time * 0.07) * amount,
      position[1] + Math.sin(time * 0.05 + 1.3) * amount * 0.4,
      position[2] + Math.cos(time * 0.06) * amount * 0.6,
    ],
    target,
  });
}

/**
 * The shots of the space. The ring is at the origin and the space's long axis
 * is z, so every shot but the drift looks from +z toward -z.
 */
export const SHOTS = {
  /** The establishing shot: the whole space, the ring small and bright in the lower middle. */
  wide: { fov: 60, at: swaying([0, 1.9, 29], [0, 15.5, -20], 0.4) },
  /** From the floor, across the ring: the ring a thin ellipse, the space towering over it. */
  low: { fov: 62, at: swaying([2.0, 0.42, 8.6], [-0.6, 9.5, -12], 0.1), focus: { range: 9, strength: 0.6 } },
  /** Over the ring into the depth, down the far axis. */
  over: { fov: 48, at: swaying([0, 3.2, 11.5], [0, 7.5, -30], 0.2) },
  /**
   * From the back of the space, off to one side: the ring small and bright left of centre, the lit arch
   * rising behind it, the scaffolded piers either side. Framed by hand on 29 Nov 2026.
   */
  nave: { fov: 62, at: swaying([-2.41, 5.34, 23.66], [9.4, 4.9, -8.45], 0.15) },
  /** The nave, held still: the town hall's hold shot. Labels sit on the picture, so the camera must not move. */
  gather: { fov: 62, at: () => ({ position: [-2.41, 5.34, 23.66], target: [9.4, 4.9, -8.45] }) },
  /** From above, the ring as a stage on the black water. */
  high: { fov: 40, at: swaying([4, 14, 22], [0, 0.5, -3], 0.3) },
  /** Close on the agent, from low: it stands about a third of the frame high, and the ring's glare stays under the frame. */
  // Shallow: the agent is sharp and the space behind it melts, so it is the agent the eye goes to.
  orb: { fov: 32, at: swaying([1.0, 0.95, 5.2], [0, ORB_HEIGHT + 0.3, 0], 0.06), focus: { range: 2.2, strength: 0.85 } },
  /** The ring from a little above, with the ten stones around it. */
  // Sharp across the whole ring (the stones stand 2.4 m either side of its middle), soft beyond it.
  choice: { fov: 46, at: swaying([0.8, 3.3, 7.8], [0, 0.75, 0], 0.08), focus: { range: 4.2, strength: 0.75 } },
  /**
   * A slow drift: the camera floats from side to side in front of the ring, in and out and up and down,
   * each on its own period, always looking past the ring into the depth. It keeps to the middle of the
   * space, where every state leaves room (in B that is the width of the main aisle).
   */
  drift: {
    fov: 54,
    at: (time: number): Framing => ({
      position: [5.2 * Math.sin(time * 0.024), 2.0 + 1.0 * Math.sin(time * 0.017 + 1.0), 17 + 4 * Math.cos(time * 0.013)],
      target: [-1.2 * Math.sin(time * 0.024), 9.5, -10],
    }),
  },
} satisfies Record<string, Shot>;

/** A shot's depth of field, if it has one of its own. */
export function shotFocus(name: ShotName): ShotFocus | null {
  return (SHOTS[name] as Shot).focus ?? null;
}

export type ShotName = keyof typeof SHOTS;
export const SHOT_NAMES = Object.keys(SHOTS) as ShotName[];

export function isShotName(value: unknown): value is ShotName {
  return typeof value === 'string' && value in SHOTS;
}
