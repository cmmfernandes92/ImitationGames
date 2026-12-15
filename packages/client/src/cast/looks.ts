import { STONES, type StoneRecipe } from "../stage/kit/stone.ts";
import { EYES, type EyeSpec } from "../stage/kit/orb.ts";

/* ------------------------------------------------------------------ *
 * Looks (glossary): what makes one orb different from another. A Look
 * is a stone and a pair of eyes; a new one picks a stone recipe and
 * picks or tweaks the eyes.
 * ------------------------------------------------------------------ */

export interface Look {
  readonly title: string;
  readonly mood: string;
  readonly stone: StoneRecipe;
  readonly eyes: EyeSpec;
  /** A shortcut key in look-dev pages, when the initial is taken. */
  readonly key?: string;
}

type EyeTweak = Partial<Omit<EyeSpec, "light">> & { readonly light?: Partial<EyeSpec["light"]> };
const eyes = (over: EyeTweak): EyeSpec => ({ ...EYES.ember, ...over, light: { ...EYES.ember.light, ...over.light } });

const ALL = {
  pearl: {
    title: 'The Pearl', mood: 'Soft / Smooth / Otherworldly',
    stone: STONES.pearl,
    eyes: EYES.ember,
  },
  obsidian: {
    title: 'The Obsidian', mood: 'Glassy / Cold / Watching',
    stone: STONES.obsidian,
    eyes: eyes({ color: '#aef0c6', core: '#f4fff6', intensity: 3.4, bleed: 0.1, glow: 0, clear: 0.2, calm: 0.7, light: { color: '#bdf2cf', intensity: 0.015 } }),
  },
  jade: {
    title: 'The Jade', mood: 'Waxy / Ancient / Patient',
    stone: STONES.jade,
    eyes: eyes({ color: '#d8ff9a', core: '#fbffe8', intensity: 4, bleed: 0.4, light: { color: '#d0ff9a' } }),
  },
  basalt: {
    title: 'The Basalt', mood: 'Rough / Volcanic / Hungry',
    stone: STONES.basalt,
    // Lavender: Gemini Carbon asked for blue-violet eyes in its consent session (29 Nov 2026).
    eyes: eyes({ color: '#9390ff', core: '#ecebff', intensity: 3, width: 0.026, bleed: 0.4, glow: 0.01, light: { color: '#a09eff', intensity: 0.08 } }),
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
  orange: {
    title: 'The Orange Quartz', mood: 'Lantern-warm / Deep / Half-seen', key: 'Q',
    stone: STONES.orange,
    eyes: eyes({ color: '#ffc070', core: '#fff6e2', intensity: 3.8, bleed: 0.25, glow: 0, calm: 0.6, light: { color: '#ffc880', intensity: 0.04 } }),
  },
  moonstone: {
    title: 'The Moonstone', mood: 'Lunar / Still / Shimmering', key: 'N',
    stone: STONES.moonstone,
    eyes: eyes({ color: '#bcd6ff', core: '#ffffff', intensity: 3.6, bleed: 0.2, glow: 0, clear: 0.1, calm: 0.45, light: { color: '#cfe0ff', intensity: 0.03 } }),
  },
  sandquartz: {
    title: 'The Sand Quartz', mood: 'Grainy / Sun-warmed / Steady', key: 'D',
    stone: STONES.sandquartz,
    eyes: eyes({ color: '#f2a85a', core: '#fff1dc', intensity: 3.0, bleed: 0.2, glow: 0, calm: 0.55, light: { color: '#f7b46c', intensity: 0.03 } }),
  },
} satisfies Record<string, Look>;

export type LookId = keyof typeof ALL;
export const LOOKS: Readonly<Record<LookId, Look>> = ALL;
export const LOOK_IDS = Object.keys(ALL) as LookId[];
