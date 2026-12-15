import type { PlaceCamera } from "../../stage/place.ts";

/** Werewolf's camera and focus style, shared by its places. */
export const WEREWOLF_CAMERA: PlaceCamera = {
  subjectRadius: 0.65,
  focusIn: 0.9,
  focusOut: 0.45,
  arrived: 0.9,
  movingFocusAfter: 0.25,
  jolt: { strength: 0.07, falloff: 30 },
  glide: 1.0,
  sway: { angle: 0.035, seconds: 26 },
  namedFocus: { subject: 0.6, reach: 0.24, outer: 0.42, easeIn: 0.9, easeOut: 0.5 },
};
