import * as THREE from "three";

/* ------------------------------------------------------------------ *
 * Procedural stone: one shader, many stones.
 *
 * Everything is computed from object-space position in the fragment
 * shader, so there are no UVs, seams or texture files — a sphere, a
 * plinth or a monolith all take the same material. A stone is just a
 * recipe (colours + a few numbers, see STONES); swapping recipes on a
 * live material is a uniform update, not a recompile.
 *
 * Layers, each with its own knobs in the recipe:
 *   mottle  — broad cloudy colour variation + fine grain
 *   veins   — bold meandering cracks / veins (masked so they stay sparse)
 *   hair    — fine hairline cracks
 *   pits    — small dark pores
 *   relief  — how much each layer carves the surface (bump)
 *   surface — PBR finish: roughness range, clearcoat, sheen, iridescence
 * Optional:
 *   flow    — { axis, stretch }: veins and mottle drawn out along one direction
 *   cracks  — { cluster, continuity, jag }: veins bunch into patches / run unbroken / how ragged
 *   veins.edge / texture / ragged — crisp vs feathered edges; grain inside; frayed outline
 *   hair.color — the fine hairlines in their own colour
 *   gradient — { color, dir, range, amount, wisp }: a colour taking over toward one side, along a smoky edge
 *   patches — { color, scale, coverage, edge, rough, zone, reach, breakup }: blotches of a second material,
 *             kept to the cap facing `zone` (reach −1 = anywhere)
 *   flecks  — { color, scale, threshold, amount, metal }: tiny sparkles (pyrite, mica)
 *   facets  — { scale, amount, glint, roughSpread }: a crystal mosaic, each face its own tint and finish
 * Optional, for stones one can partly see into. None of it is see-through: it is drawn where the eye's ray
 * would go once inside the stone, so it slides against the surface as the view turns.
 *   veils   — { color, amount, scale, depth }: sheets of cloud floating below the surface
 *   plates  — { size, tilt, amount, share, reach, flash }: cleavage blocks seen through the stone, as faint
 *             brighter rectangles and steps at several depths; `flash`: they brighten as they turn to the eye
 *   core    — { color, edge, amount, focus, rim, self }: a light held in the middle, thinning to a lit rim
 *   shimmer — { color, amount, axis, spread, scatter, billow, self, drift }: a sheen that floats inside and moves
 *             with the view (moonstone's blue). A broad glow, brightest where the stone is lit; `self`: the share
 *             of it that shines unlit; `scatter`: how far the plates show in it
 *   gradient.rough / gradient.cover — the gradient's side takes its own finish / hides the facets and plates
 * The core's `self` is the share of it that shines on its own; the rest is only as bright as the stone is lit.
 * Anything busy stays off a face the inlay asks to keep clear.
 *
 * Bump: slopes come from screen-space derivatives of the height (cheap);
 * `hq: true` evaluates the height field twice more per pixel instead.
 *
 * Inlays: a material can be given extra GLSL that carves into the same
 * height field and adds colour / emission (the orb's eyes are one).
 * The stone knows nothing about what the inlay is.
 * ------------------------------------------------------------------ */

type Vec3 = readonly [number, number, number];

/** A stone as numbers: colours are sRGB hex; scales are per object-space unit (a unit sphere ≈ 1). */
export interface StoneRecipe {
  name?: string;
  readonly base: string;
  readonly mottle: string;
  readonly light: string;
  readonly vein: string;
  readonly pit: string;
  readonly mottleP: { readonly scale: number; readonly amount: number; readonly light: number; readonly grain: number };
  readonly veins: { readonly scale: number; readonly width: number; readonly amount: number; readonly density: number; readonly halo: number; readonly edge?: number; readonly texture?: number; readonly ragged?: number };
  readonly hair: { readonly scale: number; readonly width: number; readonly amount: number; readonly density: number; readonly halo: number; readonly color?: string };
  readonly pits: { readonly scale: number; readonly amount: number; readonly threshold: number };
  readonly warp: number;
  readonly relief: { readonly lumps: number; readonly veins: number; readonly hair: number; readonly pits: number };
  readonly surface: {
    readonly rough: readonly [number, number];
    readonly veinRough?: number;
    readonly clearcoat: number;
    readonly clearcoatRoughness: number;
    readonly sheen: number;
    readonly sheenColor: string;
    readonly sheenRoughness: number;
    readonly iridescence: number;
    readonly env: number;
  };
  readonly seed: number;
  readonly flow?: { readonly axis: Vec3; readonly stretch: number };
  readonly cracks?: { readonly cluster?: number; readonly continuity?: number; readonly jag?: number };
  readonly gradient?: { readonly color: string; readonly dir?: Vec3; readonly range?: readonly [number, number]; readonly amount?: number; readonly wisp?: number; readonly rough?: number; readonly cover?: number };
  readonly patches?: { readonly color: string; readonly scale?: number; readonly coverage?: number; readonly edge?: number; readonly rough?: number; readonly zone?: Vec3; readonly reach?: number; readonly breakup?: number };
  readonly flecks?: { readonly color: string; readonly scale?: number; readonly threshold?: number; readonly amount?: number; readonly metal?: number };
  readonly facets?: { readonly scale?: number; readonly amount?: number; readonly glint?: number; readonly roughSpread?: number };
  /** Sheets of cloud below the surface. `depth`: how far below (object units). */
  readonly veils?: { readonly color: string; readonly amount?: number; readonly scale?: number; readonly depth?: number };
  /** Cleavage blocks, seen through the stone. `size`: a block's three sides (object units); `tilt`: how the lattice lies (radians
   *  about x, y, z); `share`: how many of them are bright; `reach`: how deep one sees (1 ≈ the radius of a unit sphere). */
  readonly plates?: { readonly size: Vec3; readonly tilt?: Vec3; readonly amount?: number; readonly share?: number; readonly reach?: number; readonly flash?: number };
  /** A light held in the middle. `focus`: how tightly it gathers there; `rim`: light let through the thin edge, in the `edge` colour. */
  readonly core?: { readonly color: string; readonly edge?: string; readonly amount?: number; readonly focus?: number; readonly rim?: number; readonly self?: number };
  /** A sheen floating inside, seen when one looks into the stone along `axis`. `spread`: its width (radians). `drift`: how freely it
   *  slides as the view turns (0: fixed on the stone where the axis comes out; 1: wherever the eye's ray runs along the axis). */
  readonly shimmer?: { readonly color: string; readonly amount?: number; readonly axis?: Vec3; readonly spread?: number; readonly scatter?: number; readonly billow?: number; readonly self?: number; readonly drift?: number };
}

/** Extra GLSL a material carves into the stone's height field (the orb's eyes are one). */
export interface StoneInlay {
  readonly name: string;
  readonly uniforms: Record<string, THREE.IUniform>;
  readonly glsl: string;
}

const RECIPES = {
  /** Pale greige marble-limestone: soft, chalky, hairline-cracked. The Pearl. */
  pearl: {
    base: '#b5afa6', mottle: '#7b746b', light: '#dcd8d0', vein: '#352d27', pit: '#4a4038',
    mottleP: { scale: 1.3, amount: 0.75, light: 0.5, grain: 0.07 },
    veins:   { scale: 1.2, width: 0.02, amount: 0.8, density: 0.3, halo: 0.18 },
    hair:    { scale: 3.4, width: 0.012, amount: 0.55, density: 0.5, halo: 0.12 },
    pits:    { scale: 85, amount: 0.85, threshold: 0.5 },
    warp: 0.55,
    relief:  { lumps: 0.0025, veins: 0.003, hair: 0.001, pits: 0.0005 },
    surface: { rough: [0.42, 0.66], clearcoat: 0, clearcoatRoughness: 0.5, sheen: 0.25, sheenColor: '#fff1e0', sheenRoughness: 0.7, iridescence: 0, env: 0.35 },
    seed: 1.7,
  },
  /** Spiderweb obsidian: polished black glass, faint grey flow streaks, a web of pale
   *  sage veins — long strokes along the flow, cross-linked, crazed in patches, flush with the polish. */
  obsidian: {
    base: '#0b0b0d', mottle: '#050506', light: '#36373d', vein: '#9fb6a8', pit: '#2c1512',
    mottleP: { scale: 1.2, amount: 0.7, light: 0.65, grain: 0.0 },
    veins:   { scale: 1.1, width: 0.012, amount: 0.92, density: 0.36, halo: 0.0 },
    hair:    { scale: 5.5, width: 0.02, amount: 0.8, density: 0.24, halo: 0.0 },
    pits:    { scale: 28, amount: 0.7, threshold: 0.9 },
    warp: 0.3,
    flow:    { axis: [0.55, 0.7, 0.3], stretch: 3.0 },
    cracks:  { cluster: 0.75, continuity: 0.9, jag: 0.02 },
    relief:  { lumps: 0.0012, veins: 0.0, hair: 0.0, pits: 0.0004 },
    surface: { rough: [0.2, 0.32], veinRough: 0.1, clearcoat: 0.4, clearcoatRoughness: 0.24, sheen: 0, sheenColor: '#000000', sheenRoughness: 0.5, iridescence: 0, env: 1.2 },
    seed: 7.3,
  },
  /** Mutton-fat jade: waxy green, cloudy, few faults. */
  jade: {
    base: '#6f8466', mottle: '#3f5544', light: '#b4c4a2', vein: '#2a3a2e', pit: '#2d3d30',
    mottleP: { scale: 1.6, amount: 0.8, light: 0.6, grain: 0.03 },
    veins:   { scale: 0.9, width: 0.06, amount: 0.35, density: 0.45, halo: 0.3 },
    hair:    { scale: 3.0, width: 0.03, amount: 0.2, density: 0.3, halo: 0.1 },
    pits:    { scale: 60, amount: 0.2, threshold: 0.75 },
    warp: 0.9,
    relief:  { lumps: 0.0015, veins: 0.0012, hair: 0.0005, pits: 0.0006 },
    surface: { rough: [0.34, 0.5], clearcoat: 0.25, clearcoatRoughness: 0.3, sheen: 0.6, sheenColor: '#cfe8c0', sheenRoughness: 0.5, iridescence: 0, env: 0.9 },
    seed: 3.1,
  },
  /** Vesicular basalt: charcoal, rough, peppered with gas pockets. */
  basalt: {
    base: '#3c3a39', mottle: '#252322', light: '#57534f', vein: '#151312', pit: '#0b0a0a',
    mottleP: { scale: 2.0, amount: 0.6, light: 0.35, grain: 0.12 },
    veins:   { scale: 1.3, width: 0.04, amount: 0.6, density: 0.4, halo: 0.1 },
    hair:    { scale: 3.6, width: 0.03, amount: 0.4, density: 0.4, halo: 0.05 },
    pits:    { scale: 32, amount: 1.0, threshold: 0.45 },
    warp: 0.5,
    relief:  { lumps: 0.016, veins: 0.004, hair: 0.0015, pits: 0.006 },
    surface: { rough: [0.7, 0.92], clearcoat: 0, clearcoatRoughness: 0.5, sheen: 0, sheenColor: '#000000', sheenRoughness: 0.5, iridescence: 0, env: 0.4 },
    seed: 11.9,
  },
  /** Rose quartz: milky pink, glassy-smooth, cloudy inclusions. */
  rose: {
    base: '#d8a9a6', mottle: '#b47f82', light: '#f4dcd8', vein: '#8e5d63', pit: '#a06a70',
    mottleP: { scale: 1.1, amount: 0.65, light: 0.7, grain: 0.02 },
    veins:   { scale: 1.0, width: 0.05, amount: 0.3, density: 0.5, halo: 0.35 },
    hair:    { scale: 3.4, width: 0.025, amount: 0.3, density: 0.4, halo: 0.1 },
    pits:    { scale: 60, amount: 0.0, threshold: 0.9 },
    warp: 1.0,
    relief:  { lumps: 0.001, veins: 0.0008, hair: 0.0004, pits: 0.0 },
    surface: { rough: [0.2, 0.32], clearcoat: 0.6, clearcoatRoughness: 0.24, sheen: 0.4, sheenColor: '#ffd8d4', sheenRoughness: 0.4, iridescence: 0, env: 1.0 },
    seed: 5.5,
  },
  /** Red jasper: polished tomato red, a few bold rough-edged cream bands, thin grey veins. */
  jasper: {
    base: '#c9402a', mottle: '#8e2414', light: '#e86a45', vein: '#cdbda2', pit: '#3a2420',
    mottleP: { scale: 1.1, amount: 0.6, light: 0.5, grain: 0.05 },
    veins:   { scale: 0.85, width: 0.055, amount: 0.95, density: 0.6, halo: 0.12, edge: 0.4, texture: 0.55, ragged: 0.025 },
    hair:    { scale: 3.0, width: 0.012, amount: 0.6, density: 0.3, halo: 0.0, color: '#4b4650' },
    pits:    { scale: 40, amount: 0.5, threshold: 0.8 },
    warp: 0.5,
    cracks:  { cluster: 0.3, continuity: 0.7, jag: 0.08 },
    flecks:  { color: '#f2ede2', scale: 170, threshold: 0.78, amount: 0.8, metal: 0 },
    relief:  { lumps: 0.0015, veins: 0.0015, hair: 0.0003, pits: 0.0008 },
    surface: { rough: [0.26, 0.4], veinRough: 0.6, clearcoat: 0.25, clearcoatRoughness: 0.22, sheen: 0, sheenColor: '#000000', sheenRoughness: 0.5, iridescence: 0, env: 0.8 },
    seed: 23.4,
  },
  /** Smoky quartz, as polished stone: smoky brown-grey crown, milky white base, a rusty stain low down. */
  smoky: {
    base: '#4e3d33', mottle: '#241a15', light: '#806c5d', vein: '#d6cfc4', pit: '#2a2420',
    mottleP: { scale: 1.3, amount: 0.8, light: 0.6, grain: 0.02 },
    veins:   { scale: 1.0, width: 0.01, amount: 0.5, density: 0.3, halo: 0.15 },
    hair:    { scale: 3.0, width: 0.01, amount: 0.0, density: 0.0, halo: 0.0 },
    pits:    { scale: 40, amount: 0.0, threshold: 0.9 },
    warp: 0.4,
    flow:    { axis: [0, 1, 0], stretch: 2.2 },
    gradient: { color: '#e6e0d5', dir: [0, -1, 0], range: [-0.45, 0.2], amount: 1, wisp: 0.35 },
    patches: { color: '#c4924a', scale: 2.4, coverage: 0.45, edge: 0.14, rough: 0.6, zone: [0, -1, 0], reach: 0.5 },
    flecks:  { color: '#ffffff', scale: 140, threshold: 0.74, amount: 0.6, metal: 0 },
    relief:  { lumps: 0.001, veins: 0.0, hair: 0.0, pits: 0.0 },
    surface: { rough: [0.36, 0.5], veinRough: 0.2, clearcoat: 0.1, clearcoatRoughness: 0.3, sheen: 0, sheenColor: '#000000', sheenRoughness: 0.5, iridescence: 0, env: 0.6 },
    seed: 31.7,
  },
  /** Lapis lazuli: ultramarine, grey-white calcite matrix on its crown, pyrite flecks. */
  lapis: {
    base: '#1f3cae', mottle: '#13287e', light: '#3b5ee0', vein: '#b9bab4', pit: '#0e1a48',
    mottleP: { scale: 2.2, amount: 0.7, light: 0.5, grain: 0.16 },
    veins:   { scale: 0.9, width: 0.03, amount: 0.6, density: 0.25, halo: 0.2 },
    hair:    { scale: 3.0, width: 0.01, amount: 0.0, density: 0.0, halo: 0.0 },
    pits:    { scale: 40, amount: 0.3, threshold: 0.85 },
    warp: 0.8,
    cracks:  { cluster: 0.4, continuity: 0.3, jag: 0.1 },
    patches: { color: '#8f9094', scale: 3.6, coverage: 0.52, edge: 0.06, rough: 0.8, zone: [0, 1, 0], reach: 0.1, breakup: 0.45 },
    flecks:  { color: '#d9b245', scale: 90, threshold: 0.72, amount: 1, metal: 1 },
    relief:  { lumps: 0.002, veins: 0.0008, hair: 0.0, pits: 0.0006 },
    surface: { rough: [0.3, 0.45], veinRough: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.25, sheen: 0, sheenColor: '#000000', sheenRoughness: 0.5, iridescence: 0, env: 0.8 },
    seed: 41.2,
  },
  /** Amethyst, as frosted stone: deep purple crown paling to lavender-white, colour bands, fine white fractures. */
  amethyst: {
    base: '#7a3aa6', mottle: '#3f1766', light: '#dcc6f0', vein: '#f0e8f6', pit: '#3a1a55',
    mottleP: { scale: 1.4, amount: 0.65, light: 0.5, grain: 0.03 },
    veins:   { scale: 1.1, width: 0.01, amount: 0.5, density: 0.22, halo: 0.2 },
    hair:    { scale: 3.0, width: 0.01, amount: 0.0, density: 0.0, halo: 0.0 },
    pits:    { scale: 40, amount: 0.0, threshold: 0.9 },
    warp: 0.5,
    flow:    { axis: [1, 0.15, 0.3], stretch: 2.8 },
    gradient: { color: '#e6daf0', dir: [0, -1, 0], range: [-0.1, 0.7], amount: 0.8, wisp: 0.3 },
    facets:  { scale: 4.2, amount: 0.5, glint: 0.05, roughSpread: 0.3 },
    relief:  { lumps: 0.002, veins: 0.0004, hair: 0.0, pits: 0.0 },
    surface: { rough: [0.32, 0.48], veinRough: 0.4, clearcoat: 0, clearcoatRoughness: 0.5, sheen: 0.5, sheenColor: '#ead4ff', sheenRoughness: 0.5, iridescence: 0, env: 0.9 },
    seed: 53.9,
  },
  /** Larimar: sea-blue, soft white cellular rings, grey-black host rock clinging to its base. */
  larimar: {
    base: '#62bcdb', mottle: '#3594b8', light: '#b4e6f2', vein: '#f2fbfd', pit: '#2a3a40',
    mottleP: { scale: 2.0, amount: 0.55, light: 0.6, grain: 0.03 },
    veins:   { scale: 3.0, width: 0.035, amount: 0.65, density: 1.0, halo: 0.75, edge: 1 },
    hair:    { scale: 1.0, width: 0.006, amount: 0.7, density: 0.12, halo: 0.0, color: '#e6eef0' },
    pits:    { scale: 40, amount: 0.0, threshold: 0.9 },
    warp: 0.3,
    cracks:  { cluster: 0.0, continuity: 1.0, jag: 0.03 },
    patches: { color: '#3b3b3d', scale: 2.6, coverage: 0.3, edge: 0.08, rough: 0.95, zone: [0, -1, 0], reach: 0.35, breakup: 0.2 },
    relief:  { lumps: 0.0015, veins: 0.0, hair: 0.0003, pits: 0.0 },
    surface: { rough: [0.26, 0.38], veinRough: 0.3, clearcoat: 0.3, clearcoatRoughness: 0.22, sheen: 0, sheenColor: '#000000', sheenRoughness: 0.5, iridescence: 0, env: 0.8 },
    seed: 67.1,
  },
  /** Orange quartz, a stone there isn't: smoky quartz warmed with terracotta. A deep amber crown, glassy and faceted,
   *  frosting to milky white at the base; clouds, golden planes and a lantern glow inside, golden flecks, a few rusty fractures. */
  orange: {
    base: '#d85400', mottle: '#8a2400', light: '#ff9a10', vein: '#a8641e', pit: '#5a2408',
    mottleP: { scale: 1.2, amount: 0.7, light: 0.55, grain: 0.02 },
    veins:   { scale: 1.1, width: 0.014, amount: 0.85, density: 0.34, halo: 0.35 },
    hair:    { scale: 3.2, width: 0.008, amount: 0.4, density: 0.2, halo: 0.0, color: '#ffe0b0' },
    pits:    { scale: 40, amount: 0.0, threshold: 0.9 },
    warp: 0.5,
    flow:    { axis: [0.2, 1, 0.1], stretch: 1.8 },
    cracks:  { cluster: 0.5, continuity: 0.4, jag: 0.1 },
    gradient: { color: '#fff8ee', dir: [-0.25, -1, 0.1], range: [-0.15, 0.45], amount: 0.95, wisp: 0.6, rough: 0.55, cover: 1 },
    facets:  { scale: 2.0, amount: 0.5, glint: 0.1, roughSpread: 0.15 },
    flecks:  { color: '#ffc94a', scale: 80, threshold: 0.7, amount: 0.9, metal: 1 },
    veils:   { color: '#ff9a10', amount: 0.22, scale: 1.8, depth: 0.16 },
    plates:  { size: [0.5, 0.4, 0.45], tilt: [0.4, 0.7, 0.3], amount: 0.5, share: 0.4, reach: 0.8, flash: 0.6 },
    core:    { color: '#ff5a08', edge: '#fff4e6', amount: 0.3, focus: 6, rim: 2.5, self: 0.6 },
    relief:  { lumps: 0.0012, veins: 0.0004, hair: 0.0, pits: 0.0 },
    surface: { rough: [0.14, 0.26], veinRough: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.15, sheen: 0, sheenColor: '#000000', sheenRoughness: 0.5, iridescence: 0, env: 1.0 },
    seed: 77.7,
  },
  /** Rainbow moonstone: a milky grey-white body one half sees into, faint cleavage plates showing through it at
   *  several depths, a broad blue glow floating under the polish on one side. Nothing drawn on the surface. */
  moonstone: {
    base: '#bfbdb6', mottle: '#a09e9a', light: '#ffffff', vein: '#8a8a88', pit: '#6a6e76',
    mottleP: { scale: 0.9, amount: 0.5, light: 0.4, grain: 0.0 },
    veins:   { scale: 1.2, width: 0.006, amount: 0.0, density: 0.0, halo: 0.0 },
    hair:    { scale: 4.0, width: 0.006, amount: 0.0, density: 0.0, halo: 0.0 },
    pits:    { scale: 40, amount: 0.0, threshold: 0.9 },
    warp: 0.3,
    veils:   { color: '#f3f3ee', amount: 0.35, scale: 1.2, depth: 0.25 },
    plates:  { size: [0.5, 0.36, 0.62], tilt: [0.3, 0.35, 0.5], amount: 1.8, share: 0.4, reach: 0.8, flash: 0.5 },
    core:    { color: '#e6e9ee', edge: '#ffffff', amount: 0.3, focus: 0.8, rim: 1.0, self: 0.6 },
    shimmer: { color: '#2e98ff', amount: 1.4, axis: [0.5, -0.04, 0.86], spread: 0.3, scatter: 0.25, billow: 0.25, self: 0.55, drift: 0.5 },
    relief:  { lumps: 0.0003, veins: 0.0, hair: 0.0, pits: 0.0 },
    surface: { rough: [0.14, 0.22], veinRough: 0.2, clearcoat: 1.0, clearcoatRoughness: 0.06, sheen: 0.15, sheenColor: '#eef2ff', sheenRoughness: 0.5, iridescence: 0, env: 0.7 },
    seed: 88.3,
  },
  /** Sand quartz, the Smoky Quartz's sibling: its smoky brown crown turned to sandstone, matte and fine-grained, in faint
   *  bedded bands of sand, buff and pale ochre, over the same milky quartz base, rusty stain and pale veins. */
  sandquartz: {
    base: '#c6a474', mottle: '#a3835a', light: '#e2cda4', vein: '#d6cfc4', pit: '#6e5536',
    mottleP: { scale: 1.1, amount: 0.75, light: 0.6, grain: 0.4 },
    veins:   { scale: 1.0, width: 0.01, amount: 0.5, density: 0.3, halo: 0.15 },
    hair:    { scale: 3.0, width: 0.01, amount: 0.0, density: 0.0, halo: 0.0 },
    pits:    { scale: 85, amount: 0.35, threshold: 0.55 },
    warp: 0.4,
    flow:    { axis: [0.08, 1, 0.04], stretch: 0.35 },   // under 1: features lie flat across the axis, as beds
    gradient: { color: '#e6e0d5', dir: [0, -1, 0], range: [-0.45, 0.2], amount: 1, wisp: 0.35, rough: 0.42 },
    patches: { color: '#c4924a', scale: 2.4, coverage: 0.45, edge: 0.14, rough: 0.6, zone: [0, -1, 0], reach: 0.5 },
    flecks:  { color: '#fff3d6', scale: 140, threshold: 0.7, amount: 0.8, metal: 0 },
    relief:  { lumps: 0.002, veins: 0.0, hair: 0.0, pits: 0.0004 },
    surface: { rough: [0.82, 0.95], veinRough: 0.2, clearcoat: 0, clearcoatRoughness: 0.5, sheen: 0.25, sheenColor: '#f3e2bc', sheenRoughness: 0.8, iridescence: 0, env: 0.4 },
    seed: 31.7,
  },
  /** Rough-hewn dark granite for plinths and footings. */
  plinth: {
    base: '#4a4642', mottle: '#2c2926', light: '#6a645d', vein: '#1a1715', pit: '#141210',
    mottleP: { scale: 2.4, amount: 0.7, light: 0.4, grain: 0.18 },
    veins:   { scale: 1.6, width: 0.05, amount: 0.7, density: 0.5, halo: 0.15 },
    hair:    { scale: 4.5, width: 0.04, amount: 0.5, density: 0.5, halo: 0.08 },
    pits:    { scale: 45, amount: 0.9, threshold: 0.4 },
    warp: 0.6,
    relief:  { lumps: 0.03, veins: 0.008, hair: 0.003, pits: 0.006 },
    surface: { rough: [0.78, 0.96], clearcoat: 0, clearcoatRoughness: 0.5, sheen: 0, sheenColor: '#000000', sheenRoughness: 0.5, iridescence: 0, env: 0.35 },
    seed: 19.2,
  },
} satisfies Record<string, StoneRecipe>;

/** The stones, by name. */
export const STONES: Readonly<Record<keyof typeof RECIPES, StoneRecipe>> = RECIPES;

for (const [name, s] of Object.entries(STONES)) (s as { name?: string }).name = name;

const NOISE = /* glsl */ `
// 3D simplex noise (Ashima / Stefan Gustavson, MIT)
vec3 st_mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 st_mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 st_permute(vec4 x) { return st_mod289(((x * 34.0) + 1.0) * x); }
vec4 st_invSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }
float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = st_mod289(i);
  vec4 p = st_permute(st_permute(st_permute(
            i.z + vec4(0.0, i1.z, i2.z, 1.0))
          + i.y + vec4(0.0, i1.y, i2.y, 1.0))
          + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  vec3 ns = 0.142857142857 * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = st_invSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}
float fbm3(vec3 p) { return 0.57 * snoise(p) + 0.29 * snoise(p * 2.03 + 11.1) + 0.14 * snoise(p * 4.11 + 23.7); }
`;

const PARS = /* glsl */ `
varying vec3 vStonePos;
varying vec3 vStoneNrm;       // object-space normal
varying vec3 vStoneEye;       // object-space direction to the eye (not unit)
uniform vec3 uStoneBase, uStoneMottle, uStoneLight, uStoneVein, uStonePit;
uniform vec4 uStoneMottleP;   // scale, amount, light amount, grain
uniform vec4 uStoneVeinP;     // scale, width, amount, density
uniform vec4 uStoneHairP;     // scale, width, amount, density
uniform vec3 uStonePitP;      // scale, amount, threshold
uniform vec2 uStoneHalo;      // vein halo, hair halo
uniform vec4 uStoneRelief;    // lumps, veins, hair, pits (object units)
uniform vec3 uStoneRough;     // min, max, how much rougher the veins are
uniform vec4 uStoneFlow;      // axis (unit), stretch: >1 draws veins and mottle out along the axis
uniform vec3 uStoneWeb;       // cluster (density varies by region), continuity (veins run unbroken), jag
uniform float uStoneWarp;
uniform float uStoneSeed;
uniform vec3 uStoneVein2;     // colour of the fine hairlines (defaults to the vein colour)
uniform vec3 uStoneVeinLook;  // edge softness (1 = feathered, 0.2 = crisp), grainy texture inside the veins, ragged edges
uniform vec3 uStoneGrad;      // gradient colour, blended in by direction on the sphere
uniform vec4 uStoneGradP;     // direction (unit), amount
uniform vec3 uStoneGradR;     // from, to (dot of surface direction with the gradient direction), wisp (noisy boundary)
uniform vec3 uStonePatch;     // patch colour (host rock, matrix...)
uniform vec4 uStonePatchP;    // scale, coverage, edge softness, roughness
uniform vec4 uStonePatchZ;    // zone direction (unit), zone reach (-1 = everywhere, 0.3 = that hemisphere's cap)
uniform float uStonePatchB;   // breakup: fine noise fraying the patch edges into speckle
uniform vec4 uStoneFacetP;    // scale, tint amount, edge glint, roughness spread — a crystal mosaic
uniform vec3 uStoneFleck;     // fleck colour (pyrite, mica...)
uniform vec4 uStoneFleckP;    // scale, amount, threshold, metalness
uniform vec2 uStoneGradX;     // the gradient's side: its own roughness (< 0: as the stone), how far it hides the facets and plates
uniform vec3 uStoneVeil;      // veil colour
uniform vec3 uStoneVeilP;     // amount, scale, depth below the surface
uniform mat3 uStonePlateM;    // position → plate lattice (rotation, then 1 / size)
uniform vec3 uStonePlateS;    // a plate's three sides (x = 0: no plates)
uniform vec4 uStonePlateP;    // amount, share of plates that are bright, how deep the sheets go (1 ≈ a unit sphere's radius), flash
uniform vec3 uStoneCore;      // the light in the middle
uniform vec3 uStoneCoreEdge;  // and what of it comes through the thin rim
uniform vec4 uStoneCoreP;     // amount, focus, rim, share that shines unlit
uniform vec3 uStoneShim;      // shimmer colour
uniform vec4 uStoneShimA;     // axis (unit), amount
uniform vec4 uStoneShimP;     // spread, how far the plates show in it, billow, share that shines unlit
uniform float uStoneShimDrift; // 0: it sits on the stone where the axis comes out; 1: it follows the eye's ray alone

float st_vhash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
vec3 st_hash3(vec3 p) {
  return fract(sin(vec3(dot(p, vec3(127.1, 311.7, 74.7)), dot(p, vec3(269.5, 183.3, 246.1)), dot(p, vec3(113.5, 271.9, 124.6)))) * 43758.5453);
}
// squash space along the flow axis, so features come out long along it (linear, so it maps vectors too)
vec3 stoneFlow(vec3 p) { return p + (1.0 / uStoneFlow.w - 1.0) * dot(p, uStoneFlow.xyz) * uStoneFlow.xyz; }

// cellular F2 − F1: ~0 along the borders between cells → straight-ish cracks meeting at junctions.
// .y = a per-edge id (hash of the two nearest cells), used to keep only some edges;
// n = direction between the two nearest cell points, i.e. the border's normal
vec2 st_voronoiEdge(vec3 x, out vec3 n) {
  vec3 i = floor(x), f = fract(x);
  float f1 = 8.0, f2 = 8.0;
  vec3 c1 = vec3(0.0), c2 = vec3(0.0), r1 = vec3(0.0), r2 = vec3(1.0, 0.0, 0.0);
  for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int l = -1; l <= 1; l++) {
    vec3 b = vec3(float(l), float(j), float(k));
    vec3 r = b + st_hash3(i + b) - f;
    float d = dot(r, r);
    if (d < f1) { f2 = f1; c2 = c1; r2 = r1; f1 = d; c1 = i + b; r1 = r; }
    else if (d < f2) { f2 = d; c2 = i + b; r2 = r; }
  }
  n = normalize(r2 - r1 + 1e-5);
  return vec2(sqrt(f2) - sqrt(f1), st_vhash(c1 + c2));
}

// crystal mosaic: .x = per-cell random tint, .y = distance to the cell's border
vec2 st_facet(vec3 x) {
  vec3 n;
  vec2 e = st_voronoiEdge(x, n);
  vec3 i = floor(x), f = fract(x);
  float best = 8.0; vec3 cell = vec3(0.0);
  for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int l = -1; l <= 1; l++) {
    vec3 b = vec3(float(l), float(j), float(k));
    vec3 r = b + st_hash3(i + b) - f;
    float d = dot(r, r);
    if (d < best) { best = d; cell = i + b; }
  }
  return vec2(st_vhash(cell * 1.31 + 4.0), e.x);
}

// cleavage plates, seen through the stone: a lattice of blocks, every layer and row slid against the next so
// borders don't line up. Nothing is drawn on the surface: the eye's ray is followed to a few flat sheets
// that lie across it inside the stone (flat, so the blocks' borders stay straight where a curved surface would
// bend them into rings), and what it meets on each is added up, nearer sheets counting more.
// Some plates are bright (milky, catching the light) and some clear (one sees deeper: darker).
// p = where the ray enters, dir = the way it goes, eye = the way back to the eye (all object space, unit)
// → −1..1: how much bright (+) or clear (−) plate lies along the ray
float st_plates(vec3 p, vec3 dir, vec3 eye) {
  float acc = 0.0, total = 0.0;
  float front = dot(p, eye), pace = max(-dot(dir, eye), 0.25);
  for (int k = 0; k < 5; k++) {
    float fk = float(k) / 4.0;
    float ahead = front - uStonePlateP.z * (0.75 - 0.85 * fk);   // how far behind the entry point this sheet lies
    vec3 x = uStonePlateM * (p + dir * (max(ahead, 0.0) / pace)) + uStoneSeed;
    x += 0.2 * sin(x * 2.1 + vec3(1.3, 4.1, 2.2));   // no two layers the same thickness (each axis by itself, so borders stay flat)
    float ly = floor(x.y);
    x.x += st_vhash(vec3(ly, 1.7, 9.2));
    float lx = floor(x.x);
    x.z += st_vhash(vec3(lx, ly, 4.4));
    vec3 cell = vec3(lx, ly, floor(x.z));
    float h = st_vhash(cell + 0.5);
    float bright = smoothstep(-0.08, 0.08, h - (1.0 - uStonePlateP.y));   // a plate is bright, clear or neither
    float clear = smoothstep(-0.08, 0.08, 0.6 * uStonePlateP.y - h);
    // a plate is brightest face-on to the eye's ray
    vec3 pn = normalize(st_hash3(cell + 11.0) * 2.0 - 1.0 + vec3(1e-4));
    bright *= mix(1.0, 3.0 * exp(-(1.0 - abs(dot(dir, pn))) * 6.0), uStonePlateP.w);
    // the milk between hides the deeper sheets; a sheet the ray never reaches (near the rim) doesn't count
    float w = exp(-1.6 * fk) * smoothstep(0.0, 0.12, ahead);
    acc += w * (bright - clear);
    total += exp(-1.6 * fk);
  }
  return clamp(acc / total, -1.0, 1.0);
}

// one crack/vein layer → (line, halo); P = scale, width, amount, density
// q = warped, scaled position; px = object units per pixel (0 = no antialiasing)
vec2 stoneCrack(vec3 q, vec4 P, float seed, float px) {
  float aa = px * P.x;
  q += uStoneWeb.z * vec3(snoise(q * 4.0 + 1.3), snoise(q * 4.0 + 5.9), 0.0);                            // jagged
  q += uStoneVeinLook.z * vec3(snoise(q * 13.0 + 7.1), snoise(q * 13.0 + 2.2), 0.0);                     // ragged at the edge
  vec3 n;
  vec2 e = st_voronoiEdge(q, n);
  // the flow squash fattens borders that cross it: measure the distance back in unsquashed units
  e.x /= length(stoneFlow(n));
  // keep a fraction of the cell borders (more in some regions than others),
  // fading along them so cracks start and stop — unless the stone wants them continuous
  float density = clamp(P.w + uStoneWeb.x * snoise(q * 0.16 + seed + 9.0), 0.0, 1.0);
  float fade = mix(smoothstep(-0.3, 0.4, snoise(q * 0.7 + seed + 40.0)), 1.0, uStoneWeb.y);
  float keep = step(1.0 - density, e.y) * fade;
  float w = P.y * (0.45 + 0.55 * keep);
  float line = (1.0 - smoothstep(w * (1.0 - uStoneVeinLook.x), w + aa, e.x)) * keep;
  float halo = (1.0 - smoothstep(0.0, w * 6.0 + aa, e.x)) * keep;
  return vec2(line * P.z, halo);
}

struct StoneRel { float h; float vein; float hair; float pit; float halo; float clean; };

// lod.x / lod.y fade pits / hairlines out once they shrink below a pixel (and skip them at 0)
StoneRel stoneRelief(vec3 p, vec2 lod, float px) {
  StoneRel r;
  // one meander field for both crack layers: hairlines follow the same stresses as the veins
  vec3 pf = stoneFlow(p);
  vec3 qv = pf * uStoneVeinP.x + uStoneSeed;
  vec3 meander = uStoneWarp * 0.35 * vec3(snoise(qv * 0.45 + 3.1), snoise(qv * 0.45 + 7.7), snoise(qv * 0.45 + 13.9));
  vec2 v = stoneCrack(qv + meander, uStoneVeinP, uStoneSeed, px);
  vec2 hl = vec2(0.0);
  if (lod.y > 0.0 && uStoneHairP.z > 0.0) {
    vec3 qh = pf * uStoneHairP.x + uStoneSeed + 57.0 + meander * (uStoneHairP.x / uStoneVeinP.x);
    hl = stoneCrack(qh, uStoneHairP, uStoneSeed + 57.0, px) * lod.y;
  }
  r.pit = 0.0;
  if (lod.x > 0.0 && uStonePitP.y > 0.0) {
    float pn = snoise(p * uStonePitP.x + uStoneSeed * 3.0) * 0.6 + snoise(p * uStonePitP.x * 2.3 + 91.0) * 0.4;
    float pitZone = smoothstep(-0.5, 0.5, snoise(p * 1.8 + uStoneSeed + 77.0));   // pores cluster, they don't pepper
    r.pit = smoothstep(uStonePitP.z, uStonePitP.z + 0.12, pn - 0.25 * (1.0 - pitZone)) * uStonePitP.y * lod.x;
  }
#ifdef STONE_INLAY
  // the inlay can keep its surroundings clean (e.g. no veins running through the eyes)
  float clean = 1.0 - inlayClear(p);
  v *= clean; hl *= clean; r.pit *= clean;
  r.clean = clean;
#else
  r.clean = 1.0;
#endif
  r.vein = v.x;
  r.hair = hl.x;
  r.halo = max(v.y * uStoneHalo.x, hl.y * uStoneHalo.y);
  r.h = (fbm3(p * 1.4 + uStoneSeed) + 0.25 * snoise(p * 9.0 + uStoneSeed)) * uStoneRelief.x
      - r.vein * uStoneRelief.y - r.hair * uStoneRelief.z - r.pit * uStoneRelief.w;
  return r;
}
float stoneHeight(vec3 p, vec2 lod) {
  float h = stoneRelief(p, lod, 0.0).h;
#ifdef STONE_INLAY
  h += inlayHeight(p);
#endif
  return h;
}

// Mikkelsen bump: height in object units, derivatives in view space
vec3 stonePerturb(vec3 pos, vec3 n, vec2 dH, float faceDir) {
  vec3 sx = dFdx(pos), sy = dFdy(pos);
  vec3 r1 = cross(sy, n), r2 = cross(n, sx);
  float det = dot(sx, r1) * faceDir;
  return normalize(abs(det) * n - sign(det) * (dH.x * r1 + dH.y * r2));
}
`;

// albedo, roughness and the bump are all resolved up front, so later chunks just read them
const MAP = /* glsl */ `
  vec3 stP = vStonePos;
  float stPx = length(fwidth(stP));
  vec2 stLod = vec2(1.0 - smoothstep(0.4, 1.2, stPx * uStonePitP.x),
                    1.0 - smoothstep(0.3, 1.0, stPx * uStoneHairP.x * 6.0));
  StoneRel stRel = stoneRelief(stP, stLod, stPx);

  vec3 stPf = stoneFlow(stP);
  float stM1 = fbm3(stPf * uStoneMottleP.x + uStoneSeed);
  float stM2 = snoise(stPf * uStoneMottleP.x * 3.7 + uStoneSeed * 2.0);
  vec3 stCol = mix(uStoneBase, uStoneMottle, smoothstep(-0.25, 0.75, stM1) * uStoneMottleP.y);
  stCol = mix(stCol, uStoneLight, smoothstep(0.1, 0.8, -stM1 * 0.7 + stM2 * 0.35) * uStoneMottleP.z);
  float stGrainLod = 1.0 - smoothstep(0.25, 0.8, stPx * 140.0);   // grain fades on its own scale, or it moirés at distance
  stCol *= 1.0 + uStoneMottleP.w * snoise(stP * 140.0) * stGrainLod;
  vec3 stDir = normalize(stP);
  // gradient: a colour that takes over toward one side of the stone (smoky tops, milky bases)
  float stGrad = uStoneGradP.w * smoothstep(uStoneGradR.x, uStoneGradR.y, dot(stDir, uStoneGradP.xyz) + uStoneGradR.z * (stM1 + 0.5 * stM2));
  stCol = mix(stCol, uStoneGrad * (0.85 + 0.3 * (stM1 * 0.5 + 0.5)), stGrad);
  float stRough = mix(uStoneRough.x, uStoneRough.y, smoothstep(-0.6, 0.6, stM2));
  if (uStoneGradX.x >= 0.0) stRough = mix(stRough, uStoneGradX.x, stGrad);

  // into the stone: where the eye's ray goes once it is inside. What floats below the surface is drawn there.
  vec3 stN = normalize(vStoneNrm + vec3(0.0, 1e-6, 0.0)), stV = normalize(vStoneEye + vec3(0.0, 0.0, 1e-6));
  float stNV = clamp(dot(stN, stV), 0.0, 1.0);
  vec3 stIn = refract(-stV, stN, 0.66);
  vec3 stEmit = vec3(0.0);      // light the stone gives off
  vec3 stEmitLit = vec3(0.0);   // light it gives back only as far as it is lit itself
  // veils: two sheets of cloud below the surface
  float stVeil = 0.0;
  if (uStoneVeilP.x > 0.0) {
    vec3 va = stoneFlow(stP + stIn * uStoneVeilP.z) * uStoneVeilP.y + uStoneSeed + 71.0;
    vec3 vb = stoneFlow(stP + stIn * uStoneVeilP.z * 2.4) * uStoneVeilP.y * 0.6 + uStoneSeed + 113.0;
    stVeil = clamp(0.65 * smoothstep(-0.1, 0.7, fbm3(va)) + 0.5 * smoothstep(-0.2, 0.6, fbm3(vb)), 0.0, 1.0) * uStoneVeilP.x;
    stCol = mix(stCol, uStoneVeil, stVeil);
  }
  // plates: cleavage blocks deep in the stone, the bright ones showing through as faint rectangles
  float stPlates = 0.0;
  if (uStonePlateS.x > 0.0) {
    stPlates = st_plates(stP, stIn, stV) * stRel.clean * (1.0 - uStoneGradX.y * stGrad);
    stCol = mix(stCol, stPlates > 0.0 ? uStoneLight : uStoneMottle, min(abs(stPlates) * uStonePlateP.x, 1.0));
  }
  // patches of a second material, optionally kept to one cap of the stone, never on a cleared face
  float stPatch = 0.0;
  if (uStonePatchP.x > 0.0) {
    float zone = uStonePatchZ.w <= -1.0 ? 1.0 : smoothstep(uStonePatchZ.w, uStonePatchZ.w + 0.35, dot(stDir, uStonePatchZ.xyz));
    float pn = fbm3(stP * uStonePatchP.x + uStoneSeed + 31.0) + 0.35 * zone
             + uStonePatchB * (snoise(stP * uStonePatchP.x * 7.0 + 13.0) * 0.6 + snoise(stP * uStonePatchP.x * 19.0) * 0.4);
    stPatch = smoothstep(uStonePatchP.y - uStonePatchP.z, uStonePatchP.y + uStonePatchP.z, pn) * zone * stRel.clean;
    vec3 rock = uStonePatch * (0.75 + 0.5 * (snoise(stP * 38.0 + 3.0) * 0.5 + 0.5) * stGrainLod + 0.0);
    stCol = mix(stCol, rock, stPatch);
    stRough = mix(stRough, uStonePatchP.w, stPatch);
  }
  // facets: each crystal face its own tint and finish, a faint glint along the edges
  if (uStoneFacetP.x > 0.0) {
    vec2 fc = st_facet(stoneFlow(stP) * uStoneFacetP.x + uStoneSeed * 0.7);
    float fa = uStoneFacetP.y * stRel.clean * (1.0 - uStoneGradX.y * stGrad);
    float ft = clamp(fc.x + 0.25 * stM2, 0.0, 1.0);   // colour drifts inside each face too
    vec3 tint = ft < 0.5 ? mix(uStoneMottle, uStoneBase, ft * 2.0) : mix(uStoneBase, uStoneLight, ft * 2.0 - 1.0);
    stCol = mix(stCol, tint, fa);
    stCol += uStoneLight * uStoneFacetP.z * (1.0 - smoothstep(0.0, 0.05 + stPx * uStoneFacetP.x, fc.y)) * stRel.clean * (1.0 - uStoneGradX.y * stGrad);
    stRough = clamp(stRough + uStoneFacetP.w * (fc.x - 0.5) * fa, 0.04, 1.0);
  }
  stCol = mix(stCol, mix(stCol, uStoneVein, 0.35), stRel.halo);   // dirt worked into the stone around cracks
  stCol = mix(stCol, uStoneVein2, stRel.hair);
  vec3 stVeinCol = uStoneVein * (1.0 + uStoneVeinLook.y * (snoise(stP * 42.0 + 5.0) * 0.6 + snoise(stP * 110.0) * 0.4 * stGrainLod));
  stCol = mix(stCol, stVeinCol, stRel.vein);
  stCol = mix(stCol, uStonePit, stRel.pit);
  stRough = mix(stRough, 1.0, max(max(stRel.vein, stRel.hair) * uStoneRough.z, stRel.pit * 0.6));
  // flecks: tiny metallic sparkles (they glint as the orb turns)
  float stMetal = 0.0;
  if (uStoneFleckP.y > 0.0) {
    float fl = smoothstep(uStoneFleckP.z, uStoneFleckP.z + 0.06, snoise(stP * uStoneFleckP.x + uStoneSeed * 5.0))
             * smoothstep(-0.2, 0.5, snoise(stP * 2.2 + 17.0)) * uStoneFleckP.y * stRel.clean * stLod.x;
    stCol = mix(stCol, uStoneFleck, fl);
    stRough = mix(stRough, 0.25, fl);
    stMetal = fl * uStoneFleckP.w;
  }
  // core: a light held in the middle, brightest looking straight through, veiled by the clouds before it; the thin rim lets some out
  if (uStoneCoreP.x > 0.0) {
    float through = pow(stNV, uStoneCoreP.y) * (1.0 - 0.6 * stVeil);
    float edge = (1.0 - stNV) * (1.0 - stNV) * uStoneCoreP.z;
    vec3 glow = (uStoneCore * through + uStoneCoreEdge * stCol * edge) * uStoneCoreP.x;   // what comes through the rim has passed through the stone: it takes its colour
    stEmit += glow * uStoneCoreP.w;
    stEmitLit += glow * (1.0 - uStoneCoreP.w);
  }
  // shimmer: a broad glow under the surface, seen where the eye looks into the stone along the axis. The stone
  // under it takes the colour, so it is brightest where the light falls; it stays faint on a cleared face.
  // (Added as light alone it washes out to white on a pale stone, and through the tone mapping.)
  if (uStoneShimA.w > 0.0) {
    // the layers that make it have two sides: it shows from behind as well
    float along = min(abs(dot(normalize(mix(stN, -stIn, uStoneShimDrift)), uStoneShimA.xyz)), 1.0);
    float lobe = exp(-(1.0 - along) * 2.0 / max(uStoneShimP.x * uStoneShimP.x, 1e-3));
    lobe *= mix(1.0, smoothstep(-0.7, 0.7, fbm3((stP + stIn * 0.3) * 1.1 + uStoneSeed + 201.0)), uStoneShimP.z);
    lobe *= max(1.0 + uStoneShimP.y * 2.0 * stPlates, 0.0);
    float sh = lobe * uStoneShimA.w * (0.45 + 0.55 * stRel.clean);
    float cover = 1.0 - exp(-4.5 * sh);   // solid at its heart, fading smoothly into the stone
    stCol = mix(stCol, uStoneShim, 0.95 * cover);
    stEmit *= 1.0 - 0.8 * cover;      // and it stands in front of the stone's other lights
    stEmitLit *= 1.0 - 0.8 * cover;
    // its own light: squared, for a bright heart and faint fringes, and the heart burns paler. Held to 1: more only
    // bleaches it. What it gives back of the light on it is less than the stone under it already does.
    float glow = min(sh, 1.0);
    stEmit += mix(uStoneShim, vec3(0.1, 0.65, 1.0), 0.4 * min(lobe * lobe, 1.0)) * glow * glow * uStoneShimP.w;
    stEmitLit += uStoneShim * glow * (1.0 - uStoneShimP.w) * 0.6;
  }
#ifdef STONE_INLAY
  inlayShade(stP, stCol, stRough, stEmit);
#endif
  diffuseColor.rgb *= stCol;
  totalEmissiveRadiance += stEmit;

#ifdef STONE_HQ_BUMP
  // two extra full evaluations of the height field: per-pixel slopes
  float stH0 = stoneHeight(stP, stLod);
  vec2 stDH = vec2(stoneHeight(stP + dFdx(stP), stLod) - stH0,
                   stoneHeight(stP + dFdy(stP), stLod) - stH0);
#else
  // hardware derivatives of the height already computed: ~3x cheaper, slopes per 2x2 pixel quad
  float stH0 = stRel.h;
  #ifdef STONE_INLAY
    stH0 += inlayHeight(stP);
  #endif
  vec2 stDH = vec2(dFdx(stH0), dFdy(stH0));
#endif
`;

// after the lights: what the stone gives back of the light on it (the lit share of core and shimmer)
const LIT = /* glsl */ `
  if (stEmitLit.r + stEmitLit.g + stEmitLit.b > 0.0) {
    const vec3 stLuma = vec3(0.3, 0.55, 0.15);
    float stLight = dot(reflectedLight.directDiffuse + reflectedLight.indirectDiffuse, stLuma) / max(dot(diffuseColor.rgb, stLuma), 0.08);
    totalEmissiveRadiance += stEmitLit * clamp(stLight, 0.0, 4.0);
  }
`;

function srgb(hex: string): THREE.Color { return new THREE.Color(hex); }   // three converts sRGB hex to linear on set

function stoneUniforms() {
  return {
    uStoneBase: { value: new THREE.Color() }, uStoneMottle: { value: new THREE.Color() }, uStoneLight: { value: new THREE.Color() },
    uStoneVein: { value: new THREE.Color() }, uStonePit: { value: new THREE.Color() },
    uStoneMottleP: { value: new THREE.Vector4() }, uStoneVeinP: { value: new THREE.Vector4() }, uStoneHairP: { value: new THREE.Vector4() },
    uStonePitP: { value: new THREE.Vector3() }, uStoneHalo: { value: new THREE.Vector2() }, uStoneRelief: { value: new THREE.Vector4() },
    uStoneRough: { value: new THREE.Vector3() }, uStoneFlow: { value: new THREE.Vector4(0, 1, 0, 1) }, uStoneWeb: { value: new THREE.Vector3() },
    uStoneWarp: { value: 0 }, uStoneSeed: { value: 0 },
    uStoneVein2: { value: new THREE.Color() }, uStoneVeinLook: { value: new THREE.Vector3(1, 0, 0) }, uStoneGrad: { value: new THREE.Color() }, uStoneGradP: { value: new THREE.Vector4(0, 1, 0, 0) },
    uStoneGradR: { value: new THREE.Vector3(0, 1, 0) }, uStonePatch: { value: new THREE.Color() }, uStonePatchP: { value: new THREE.Vector4() },
    uStonePatchZ: { value: new THREE.Vector4(0, -1, 0, -1) }, uStonePatchB: { value: 0 }, uStoneFacetP: { value: new THREE.Vector4() }, uStoneFleck: { value: new THREE.Color() }, uStoneFleckP: { value: new THREE.Vector4() },
    uStoneGradX: { value: new THREE.Vector2(-1, 0) }, uStoneVeil: { value: new THREE.Color() }, uStoneVeilP: { value: new THREE.Vector3() },
    uStonePlateM: { value: new THREE.Matrix3() }, uStonePlateS: { value: new THREE.Vector3() }, uStonePlateP: { value: new THREE.Vector4() },
    uStoneCore: { value: new THREE.Color() }, uStoneCoreEdge: { value: new THREE.Color() }, uStoneCoreP: { value: new THREE.Vector4() },
    uStoneShim: { value: new THREE.Color() }, uStoneShimA: { value: new THREE.Vector4(0, 0, 1, 0) }, uStoneShimP: { value: new THREE.Vector4(0.5, 0, 0, 0) }, uStoneShimDrift: { value: 1 },
    uStoneBump: { value: 1 },
  };
}

/**
 * A stone material. `inlay` (optional) = { name, uniforms, glsl } where glsl defines
 *   float inlayHeight(vec3 p)                                        — carve the height field
 *   float inlayClear(vec3 p)                                         — 0..1: clear the stone's veins and pits here
 *   void  inlayShade(vec3 p, inout vec3 albedo, inout float rough, inout vec3 emit)
 */
export function makeStoneMaterial(
  recipe: StoneRecipe = STONES.pearl,
  { inlay = null, flatShading = false, hq = false }: { inlay?: StoneInlay | null; flatShading?: boolean; hq?: boolean } = {},
): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0, flatShading });
  const uniforms = stoneUniforms();
  m.defines = {};
  if (inlay) {
    Object.assign(uniforms, inlay.uniforms);
    m.defines.STONE_INLAY = '';
  }
  if (hq) m.defines.STONE_HQ_BUMP = '';   // close-up hero shots: per-pixel bump slopes
  const own = (shader: THREE.WebGLProgramParametersWithUniforms): void => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vStonePos;\nvarying vec3 vStoneNrm;\nvarying vec3 vStoneEye;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvStonePos = position;\nvStoneNrm = normal;')
      // to the eye, back in the object's own space (v * M = transpose(M) * v: right for a turned, evenly scaled object)
      .replace('#include <project_vertex>', '#include <project_vertex>\nvStoneEye = (-mvPosition.xyz) * mat3(modelViewMatrix);');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uStoneBump;\n${NOISE}\n${inlay ? inlay.glsl : ''}\n${PARS}`)
      .replace('#include <map_fragment>', MAP)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = stRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = max(metalness, stMetal);')
      .replace('#include <normal_fragment_maps>', 'normal = stonePerturb(-vViewPosition, normal, stDH * uStoneBump, faceDirection);')
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n${LIT}`);
  };
  m.onBeforeCompile = own;
  m.userData.beforeCompile = own;   // fog.js chains onto this instead of replacing it
  m.userData.stone = uniforms;
  // whatever chains onto onBeforeCompile later (the fog) changes the program, so it is part of the key
  m.customProgramCacheKey = function (this: THREE.Material) { return `stone:${inlay?.name ?? ""}:${this.onBeforeCompile.toString()}`; };
  setStone(m, recipe);
  return m;
}

/** Re-skin a stone material in place. Uniforms only, unless the recipe switches
 *  clearcoat / sheen / iridescence on or off — three recompiles for those. */
export function setStone(m: THREE.MeshPhysicalMaterial, s: StoneRecipe): THREE.MeshPhysicalMaterial {
  const u = m.userData.stone as ReturnType<typeof stoneUniforms>;
  u.uStoneBase.value.set(srgb(s.base));
  u.uStoneMottle.value.set(srgb(s.mottle));
  u.uStoneLight.value.set(srgb(s.light));
  u.uStoneVein.value.set(srgb(s.vein));
  u.uStonePit.value.set(srgb(s.pit));
  u.uStoneMottleP.value.set(s.mottleP.scale, s.mottleP.amount, s.mottleP.light, s.mottleP.grain);
  u.uStoneVeinP.value.set(s.veins.scale, s.veins.width, s.veins.amount, s.veins.density);
  u.uStoneHairP.value.set(s.hair.scale, s.hair.width, s.hair.amount, s.hair.density);
  u.uStonePitP.value.set(s.pits.scale, s.pits.amount, s.pits.threshold);
  u.uStoneHalo.value.set(s.veins.halo, s.hair.halo);
  u.uStoneRelief.value.set(s.relief.lumps, s.relief.veins, s.relief.hair, s.relief.pits);
  u.uStoneRough.value.set(...s.surface.rough, s.surface.veinRough ?? 0.6);
  const flow = s.flow ?? { axis: [0, 1, 0] as const, stretch: 1 };
  const axis = new THREE.Vector3(...flow.axis).normalize();
  u.uStoneFlow.value.set(axis.x, axis.y, axis.z, flow.stretch);
  u.uStoneWeb.value.set(s.cracks?.cluster ?? 0, s.cracks?.continuity ?? 0, s.cracks?.jag ?? 0.06);
  u.uStoneWarp.value = s.warp;
  u.uStoneSeed.value = s.seed;
  u.uStoneVein2.value.set(srgb(s.hair.color ?? s.vein));
  u.uStoneVeinLook.value.set(s.veins.edge ?? 1, s.veins.texture ?? 0, s.veins.ragged ?? 0);
  const g = s.gradient, gd = new THREE.Vector3(...(g?.dir ?? ([0, 1, 0] as const))).normalize();
  u.uStoneGrad.value.set(srgb(g?.color ?? s.base));
  u.uStoneGradP.value.set(gd.x, gd.y, gd.z, g ? (g.amount ?? 1) : 0);
  u.uStoneGradR.value.set(...(g?.range ?? ([0, 1] as const)), g?.wisp ?? 0);
  u.uStoneGradX.value.set(g?.rough ?? -1, g?.cover ?? 0);
  const ve = s.veils;
  u.uStoneVeil.value.set(srgb(ve?.color ?? s.light));
  u.uStoneVeilP.value.set(ve ? (ve.amount ?? 0.5) : 0, ve?.scale ?? 1.6, ve?.depth ?? 0.12);
  const pl = s.plates;
  if (pl) {
    // rows = the lattice's axes over a plate's size: position → plate coordinates
    const e = u.uStonePlateM.value.setFromMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...(pl.tilt ?? ([0, 0, 0] as const))))).transpose().elements;
    pl.size.forEach((side, row) => { for (let col = 0; col < 3; col++) e[col * 3 + row] = (e[col * 3 + row] as number) / side; });
  }
  u.uStonePlateS.value.set(...(pl?.size ?? ([0, 0, 0] as const)));
  u.uStonePlateP.value.set(pl?.amount ?? 0.5, THREE.MathUtils.clamp(pl?.share ?? 0.4, 0.01, 1), pl?.reach ?? 0.8, pl?.flash ?? 0);
  const co = s.core;
  u.uStoneCore.value.set(srgb(co?.color ?? '#000000'));
  u.uStoneCoreEdge.value.set(srgb(co?.edge ?? co?.color ?? '#000000'));
  u.uStoneCoreP.value.set(co ? (co.amount ?? 0.3) : 0, Math.max(0.05, co?.focus ?? 2), co?.rim ?? 0, co?.self ?? 0.5);
  const sh = s.shimmer, sa = new THREE.Vector3(...(sh?.axis ?? ([0, 0, 1] as const))).normalize();
  u.uStoneShim.value.set(srgb(sh?.color ?? '#000000'));
  u.uStoneShimA.value.set(sa.x, sa.y, sa.z, sh ? (sh.amount ?? 0.6) : 0);
  u.uStoneShimP.value.set(sh?.spread ?? 0.5, sh?.scatter ?? 0, sh?.billow ?? 0, sh?.self ?? 0.3);
  u.uStoneShimDrift.value = sh?.drift ?? 1;
  const pt = s.patches, pd = new THREE.Vector3(...(pt?.zone ?? ([0, -1, 0] as const))).normalize();
  u.uStonePatch.value.set(srgb(pt?.color ?? s.base));
  u.uStonePatchP.value.set(pt?.scale ?? 0, pt?.coverage ?? 0.3, pt?.edge ?? 0.05, pt?.rough ?? 0.9);
  u.uStonePatchZ.value.set(pd.x, pd.y, pd.z, pt?.reach ?? -1);
  u.uStonePatchB.value = pt?.breakup ?? 0;
  const fa = s.facets;
  u.uStoneFacetP.value.set(fa?.scale ?? 0, fa?.amount ?? 0.6, fa?.glint ?? 0, fa?.roughSpread ?? 0);
  const fk = s.flecks;
  u.uStoneFleck.value.set(srgb(fk?.color ?? '#000000'));
  u.uStoneFleckP.value.set(fk?.scale ?? 120, fk ? (fk.amount ?? 1) : 0, fk?.threshold ?? 0.7, fk?.metal ?? 1);
  const f = s.surface;
  Object.assign(m, {
    clearcoat: f.clearcoat, clearcoatRoughness: f.clearcoatRoughness,
    sheen: f.sheen, sheenRoughness: f.sheenRoughness,
    iridescence: f.iridescence, iridescenceIOR: 1.6, iridescenceThicknessRange: [180, 520],
    envMapIntensity: f.env,
  });
  m.sheenColor.set(f.sheenColor);
  m.name = `stone:${s.name ?? '?'}`;
  return m;
}
