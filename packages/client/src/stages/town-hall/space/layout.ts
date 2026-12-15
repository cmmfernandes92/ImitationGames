/**
 * The few dimensions every part of the space agrees on (metres, y up).
 * The ring lies on the floor at the origin and the space's long axis is z:
 * shots look from +z toward -z.
 */
export const RING_RADIUS = 2.4;

/** Where the agent floats: the height of its centre above the middle of the ring, and its radius. */
export const ORB_HEIGHT = 1.7;
export const ORB_RADIUS = 0.55;
/** A stone's radius while it is carried into the being, before it swells to the being's size. */
export const CARRIED_RADIUS = 0.33;

/** Nothing is ever built inside this radius: the arena stays clear. */
export const ARENA_RADIUS = 7.5;

/** Below this height the arena is kept clear; beams may cross above it. */
export const ARENA_CLEAR_HEIGHT = 9;

/** Height by which the architecture has lost itself in the dark: the space towers far over the ring. */
export const SPACE_HEIGHT = 110;

/** How far the space reaches from the ring before the haze has swallowed it. */
export const SPACE_REACH = 90;
