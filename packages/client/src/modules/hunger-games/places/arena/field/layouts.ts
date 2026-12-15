import type { FieldLayoutSource } from "./layout.ts";

/**
 * Typed Hunger Games arena field layouts (`fields/hunger-games.json` and `fields/hunger-games-dome.json`),
 * with Vite asset URLs for the four 4k Poly Haven Qwantani HDR skies in `assets/skies/`.
 */

/** Vite-resolved URLs for the four 4k sky HDRs kept in `assets/skies/`. */
export const SKY_URLS = {
  morning: new URL("../../../assets/skies/qwantani_sunrise_puresky_4k.hdr", import.meta.url).href,
  day: new URL("../../../assets/skies/qwantani_afternoon_puresky_4k.hdr", import.meta.url).href,
  dusk: new URL("../../../assets/skies/qwantani_dusk_2_puresky_4k.hdr", import.meta.url).href,
  night: new URL("../../../assets/skies/qwantani_night_puresky_4k.hdr", import.meta.url).href,
} as const;

/** Plain open-sky arena layout (`fields/hunger-games.json`). */
export const HUNGER_GAMES_FIELD: FieldLayoutSource = {
  name: "hunger-games",
  title: "The arena",
  seed: 7,
  sectors: {
    N: { kind: "forest" },
    NE: { kind: "mountains" },
    SE: { kind: "lagoon" },
    S: { kind: "jungle" },
    SW: { kind: "ruins" },
    NW: { kind: "pond" },
  },
  focus: "all",
  orbs: "auto",
  time: "day",
};

/** Full show arena layout under its geodesic dome with photographed 4k skies (`fields/hunger-games-dome.json`). */
export const HUNGER_GAMES_DOME_FIELD: FieldLayoutSource = {
  name: "hunger-games-dome",
  title: "The arena under its dome",
  seed: 7,
  sectors: {
    N: { kind: "forest" },
    NE: { kind: "mountains" },
    SE: { kind: "lagoon" },
    S: { kind: "jungle" },
    SW: { kind: "ruins" },
    NW: { kind: "pond" },
  },
  focus: "all",
  orbs: "auto",
  screen: {
    radius: 48.7,
    frequency: 6,
    seed: 41,
    margin: 1.2,
    auto: true,
  },
  time: "dusk",
  times: {
    morning: {
      sun: { azimuth: 60, elevation: 9, color: "#ffb27a", intensity: 3.4 },
      hemi: { sky: "#a9bcd6", ground: "#6b5a4c", intensity: 0.7 },
      env: 0.8,
      exposure: 1.1,
      fogColor: null,
      fog: 0.0026,
      picture: { url: SKY_URLS.morning, sunAt: 0.6001, gain: 0.26, sun: 0 },
      dome: 1.3,
    },
    day: {
      sun: { azimuth: 296, elevation: 40.8, color: "#fff0dc", intensity: 5.2 },
      hemi: { sky: "#b8c8e8", ground: "#8a7358", intensity: 0.6 },
      env: 0.6,
      exposure: 1.05,
      fogColor: null,
      fog: 0.0018,
      picture: { url: SKY_URLS.day, sunAt: 0.6001, gain: 1.1, sun: 0 },
      dome: 1.5,
    },
    dusk: {
      sun: { intensity: 1.9, color: "#ffb892", elevation: 12 },
      hemi: { sky: "#a9acd0", ground: "#6a5f66", intensity: 1.0 },
      env: 0.9,
      glint: 0,
      exposure: 1.25,
      fogColor: null,
      fog: 0.0022,
      picture: { url: SKY_URLS.dusk, sunAt: 0.604, gain: 0.2, sun: 0 },
      dome: 1.4,
    },
    night: {
      sun: { azimuth: 300, elevation: 42, intensity: 2.4 },
      hemi: { intensity: 0.75 },
      env: 0.6,
      exposure: 1.3,
      fogColor: null,
      fog: 0.0026,
      picture: { url: SKY_URLS.night, sunAt: 0.63, gain: 0.06, tint: "#8fa6ff", low: 0.88, sun: 0.35 },
      dome: 0.6,
    },
  },
};
