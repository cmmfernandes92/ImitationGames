import { STONES } from './stone.js';
import { EYES } from './orb.js';

/* ------------------------------------------------------------------ *
 * Orb characters = a stone + a pair of eyes (+ optionally a float).
 * New character: pick a stone recipe, pick or tweak eyes, done.
 * `key` picks its shortcut in the council when its initial is taken.
 * ------------------------------------------------------------------ */

const eyes = (over) => ({ ...EYES.ember, ...over, light: { ...EYES.ember.light, ...over.light } });

export const CHARACTERS = {
  pearl: {
    title: 'The Pearl', mood: 'Soft / Smooth / Otherworldly',
    stone: STONES.pearl,
    eyes: EYES.ember,
  },
  obsidian: {
    title: 'The Obsidian', mood: 'Glassy / Cold / Watching',
    stone: STONES.obsidian,
    eyes: eyes({ color: '#aef0c6', core: '#f4fff6', intensity: 3.4, bleed: 0.1, glow: 0, clear: 0.2, light: { color: '#bdf2cf', intensity: 0.015 } }),
  },
  jade: {
    title: 'The Jade', mood: 'Waxy / Ancient / Patient',
    stone: STONES.jade,
    eyes: eyes({ color: '#d8ff9a', core: '#fbffe8', intensity: 4, bleed: 0.4, light: { color: '#d0ff9a' } }),
  },
  basalt: {
    title: 'The Basalt', mood: 'Rough / Volcanic / Hungry',
    stone: STONES.basalt,
    eyes: eyes({ color: '#ff3a12', core: '#ffc890', intensity: 5, width: 0.026, bleed: 0.2, glow: 0.01, light: { color: '#ff4a1a', intensity: 0.08 } }),
  },
  rose: {
    title: 'The Rose', mood: 'Milky / Gentle / Uncanny',
    stone: STONES.rose,
    eyes: eyes({ color: '#7fd8ff', core: '#f2fbff', intensity: 4, bleed: 0.3, light: { color: '#90dcff' } }),
  },
  jasper: {
    title: 'The Jasper', mood: 'Fierce / Banded / Warm-blooded', key: 'E',
    stone: STONES.jasper,
    eyes: eyes({ color: '#ffe2b8', core: '#fffaf0', intensity: 3.2, bleed: 0.15, glow: 0, calm: 0.55, light: { color: '#ffe0b0', intensity: 0.03 } }),
  },
  smoky: {
    title: 'The Smoky Quartz', mood: 'Hazy / Quiet / Old', key: 'K',
    stone: STONES.smoky,
    eyes: eyes({ color: '#a9d2ff', core: '#f2f8ff', intensity: 3.4, bleed: 0.15, glow: 0, calm: 0.55, light: { color: '#b8d8ff', intensity: 0.03 } }),
  },
  lapis: {
    title: 'The Lapis', mood: 'Royal / Starry / Proud', key: 'L',
    stone: STONES.lapis,
    eyes: eyes({ color: '#ffcc55', core: '#fff4d0', intensity: 3.6, bleed: 0.15, glow: 0, calm: 0.55, light: { color: '#ffd070', intensity: 0.03 } }),
  },
  amethyst: {
    title: 'The Amethyst', mood: 'Dreamy / Frosted / Strange', key: 'A',
    stone: STONES.amethyst,
    eyes: eyes({ color: '#ffd0f0', core: '#fff6fc', intensity: 3.2, bleed: 0.2, glow: 0, calm: 0.75, light: { color: '#ffd8f4', intensity: 0.03 } }),
  },
  larimar: {
    title: 'The Larimar', mood: 'Tidal / Bright / Kind', key: 'M',
    stone: STONES.larimar,
    eyes: eyes({ color: '#ff9a7a', core: '#fff0ea', intensity: 3.4, bleed: 0.2, glow: 0, calm: 0.85, light: { color: '#ffa888', intensity: 0.03 } }),
  },
};
