import type { PlaceCamera } from "../../stage/place.ts";

/**
 * The Hunger Games' camera and focus style, shared by the arena and the Gamemakers' room.
 * Values come from the sandbox (`references/wereolf/js/`), falling back to today's client values where the sandbox has no counterpart.
 */
export const HUNGER_GAMES_CAMERA: PlaceCamera = {
  /** `field.layout.orb.radius * 1.5` (`references/wereolf/js/hunger/main.js:48`, `orb.radius = 0.25` in `js/field/layout.js:70`). */
  subjectRadius: 0.375,
  /** `easeIn = 0.9` (`references/wereolf/js/show/focus.js:139`). */
  focusIn: 0.9,
  /** `easeOut = 0.5` (`references/wereolf/js/show/focus.js:139`). */
  focusOut: 0.5,
  /** No counterpart in sandbox; keeps today's client value. */
  arrived: 0.9,
  /** `after: 0.25` (`references/wereolf/js/hunger/arena-place.js:357`). */
  movingFocusAfter: 0.25,
  /** No camera jolt in sandbox; keeps today's client values. */
  jolt: { strength: 0.07, falloff: 30 },
  /** `f.time ?? 1.2` (`references/wereolf/js/hunger/arena-place.js:339`, `js/hunger/stage.js:39,41`). */
  glide: 1.2,
  /** Directed shots in sandbox had no idle sway (`references/wereolf/js/camera.js:66,125`); period has no sandbox counterpart. */
  sway: { angle: 0, seconds: 26 },
  /**
   * Named-subject focus style: `subject = field.layout.orb.radius * 1.5` (`references/wereolf/js/hunger/main.js:48`,
   * `orb.radius = 0.25` in `js/field/layout.js:70`); remaining dials from `makeFocus` defaults (`js/show/focus.js:139`).
   */
  namedFocus: { subject: 0.375, reach: 0.24, outer: 0.42, easeIn: 0.9, easeOut: 0.5 },
};
