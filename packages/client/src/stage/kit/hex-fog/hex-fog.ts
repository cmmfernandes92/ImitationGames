import * as THREE from "three";
import { noiseVolume } from "../fog.ts";
import { makeCellGrid, type SpreadOptions } from "./cells.ts";
import { landUnder } from "./ground.ts";
import type { HexKey } from "./hex.ts";
import { HexFogPass, type DepthSource } from "./pass.ts";
import type { HexFogUniforms } from "./shaders.ts";

export { HexFogPass, type DepthSource } from "./pass.ts";
export { type HexFogUniforms } from "./shaders.ts";
export { type SpreadOptions } from "./cells.ts";
export { noiseVolume } from "../fog.ts";
export { landUnder, type GroundMap } from "./ground.ts";
export { hexAt, hexBearing, hexCentre, hexDistance, hexKey, ORIGIN, parseHex, type Axial, type HexKey } from "./hex.ts";

/** Default look parameters for the raymarched hex-cell fog. */
export const HEX_FOG_DEFAULTS = {
  /** Lit body colour. */
  thick: "#8a76a6",
  /** Self-shadowed interior colour. */
  deep: "#3b1d5c",
  /** Thin-edge tint. */
  thin: "#a3a35c",
  /** Blend share of `thin` in low-density edges (0–1). */
  thinMix: 0.3,
  /** Self-illumination so fog remains readable at night. */
  glow: 0.05,
  /** Foot-of-wall boundary highlight where fog meets a clear hex. */
  line: 0.9,
  /** Fog top heights after 1, 2 and 3 nights, metres. */
  heights: [0.7, 2.0, 4.0] as readonly [number, number, number],
  /** Optical extinction per metre after 1, 2 and 3 nights. */
  dense: [0.36, 0.5, 0.85] as readonly [number, number, number],
  /** Breakup factor when new and when old (0–1). */
  breakup: [0.95, 0.4] as readonly [number, number],
  /** Radial age ramp outward toward the boundary, nights per hex width. */
  ramp: 0.3,
  /** Distance (metres) either side of a shared fog edge over which ages blend. */
  blend: 3.2,
  /** Distance (metres) from a clear boundary or outer rim over which fog piles up. */
  lean: 1.3,
  /** Drift velocity `[x, y, z]`, metres per second. */
  wind: [0.35, 0.02, 0.12] as readonly [number, number, number],
  /** Lowest elevation filled in hollows, metres. */
  floor: -1.5,
  /** Target raymarch step size, metres (clamped to 2–10 steps per hex). */
  step: 1.1,
} as const;

/** Optional look overrides for `makeHexFog`. */
export interface HexFogLook {
  readonly thick?: THREE.ColorRepresentation;
  readonly deep?: THREE.ColorRepresentation;
  readonly thin?: THREE.ColorRepresentation;
  readonly thinMix?: number;
  readonly glow?: number;
  readonly line?: number;
  readonly heights?: readonly [number, number, number];
  readonly dense?: readonly [number, number, number];
  readonly breakup?: readonly [number, number];
  readonly ramp?: number;
  readonly blend?: number;
  readonly lean?: number;
  readonly wind?: readonly [number, number, number];
  readonly floor?: number;
  readonly step?: number;
}

/** Options for `makeHexFog`. */
export interface HexFogOptions extends HexFogLook {
  /** Hex circumradius, metres. */
  readonly size: number;
  /** Outer bounding sphere radius, metres. */
  readonly radius: number;
  /** Seed offset for the 3D noise volume (default 0). */
  readonly seed?: number;
  /** Ground elevation callback `(x, z) => y` in metres (default flat 0). */
  readonly heightAt?: (x: number, z: number) => number;
  /** Fog render scale relative to the frame (rounded to a whole divisor 1–4; default 0.5). */
  readonly scale?: number;
}

/** Resolved options held on a built `HexFog`. */
export interface ResolvedHexFogOptions {
  readonly size: number;
  readonly radius: number;
  readonly seed: number;
  readonly heightAt: (x: number, z: number) => number;
  readonly scale: number;
  readonly thick: THREE.ColorRepresentation;
  readonly deep: THREE.ColorRepresentation;
  readonly thin: THREE.ColorRepresentation;
  readonly thinMix: number;
  readonly glow: number;
  readonly line: number;
  readonly heights: readonly [number, number, number];
  readonly dense: readonly [number, number, number];
  readonly breakup: readonly [number, number];
  readonly ramp: number;
  readonly blend: number;
  readonly lean: number;
  readonly wind: readonly [number, number, number];
  readonly floor: number;
  readonly step: number;
}

/** Lighting update passed to `HexFog.light`. */
export interface HexFogLight {
  readonly sun?: THREE.Color;
  readonly ambient?: THREE.Color;
  readonly toSun?: THREE.Vector3;
}

/** Game-agnostic raymarched fog over an axial hex grid. */
export interface HexFog {
  /** Live uniforms bound to every `HexFogPass` created from this fog. */
  readonly uniforms: HexFogUniforms;
  /** Resolved configuration values. */
  readonly options: ResolvedHexFogOptions;
  /** Target nights per currently fogged hex. */
  readonly nights: ReadonlyMap<HexKey, number>;
  /** True while at least one hex currently draws fog. */
  readonly any: boolean;
  /** World height (metres) of the fog top at `(x, z)` (with optional horizontal `reach`), or `−Infinity` when clear. */
  fogTop(x: number, z: number, reach?: number): number;
  /** Builds a post-processing pass bound to `camera` and the stage's depth holder `depth`. */
  pass(camera: THREE.PerspectiveCamera, depth: DepthSource): HexFogPass;
  /** Sets fogged hexes and their ages (nights) immediately, clearing all others. */
  set(nights?: ReadonlyMap<HexKey, number>): void;
  /** Animates newly fogged hexes rolling in and existing fogged hexes ageing to their new nights. */
  spread(nights: ReadonlyMap<HexKey, number>, options?: SpreadOptions): void;
  /** Triggers a brief upward surge on one already-fogged hex. */
  surge(key: HexKey): void;
  /** Updates the sun colour, ambient colour and unit direction toward the sun. */
  light(lighting: HexFogLight): void;
  /** Advances wind drift, active spreads and surges by `dt` seconds. */
  update(dt: number): void;
  /** Frees GPU textures and all passes created via `pass()`. */
  dispose(): void;
}

/** Creates a raymarched volumetric fog over chosen hexes of a flat-top axial grid. */
export function makeHexFog(options: HexFogOptions): HexFog {
  const D = HEX_FOG_DEFAULTS;
  const resolved: ResolvedHexFogOptions = {
    size: options.size,
    radius: options.radius,
    seed: options.seed ?? 0,
    heightAt: options.heightAt ?? (() => 0),
    scale: options.scale ?? 0.5,
    thick: options.thick ?? D.thick,
    deep: options.deep ?? D.deep,
    thin: options.thin ?? D.thin,
    thinMix: options.thinMix ?? D.thinMix,
    glow: options.glow ?? D.glow,
    line: options.line ?? D.line,
    heights: options.heights ?? D.heights,
    dense: options.dense ?? D.dense,
    breakup: options.breakup ?? D.breakup,
    ramp: options.ramp ?? D.ramp,
    blend: options.blend ?? D.blend,
    lean: options.lean ?? D.lean,
    wind: options.wind ?? D.wind,
    floor: options.floor ?? D.floor,
    step: options.step ?? D.step,
  };

  const passes: HexFogPass[] = [];
  const grid = makeCellGrid({
    size: resolved.size,
    heights: resolved.heights,
    heightAt: resolved.heightAt,
    onWrite(hasAny) {
      for (const p of passes) {
        p.wanted = hasAny;
        p.enabled = hasAny && !p.away;
      }
    },
  });

  const noise = noiseVolume(32, 11 + resolved.seed);
  const ground = landUnder(resolved.heightAt, resolved.radius);
  const top = Math.max(...resolved.heights) * 2.3 + ground.top;

  const uniforms: HexFogUniforms = {
    tDepth: { value: null },
    tLow: { value: null },
    uK: { value: 2 },
    uCells: { value: grid.texture },
    uNoise: { value: noise },
    uProjInv: { value: new THREE.Matrix4() },
    uCamWorld: { value: new THREE.Matrix4() },
    uCamPos: { value: new THREE.Vector3() },
    uGround: { value: ground.texture },
    uReach: { value: ground.reach },
    uGroundTop: { value: ground.top },
    uTime: { value: 0 },
    uSize: { value: resolved.size },
    uRadius: { value: resolved.radius - 0.12 },
    uFloor: { value: resolved.floor },
    uTop: { value: top },
    uStep: { value: resolved.step },
    uThick: { value: new THREE.Color(resolved.thick) },
    uDeep: { value: new THREE.Color(resolved.deep) },
    uThin: { value: new THREE.Color(resolved.thin) },
    uThinMix: { value: resolved.thinMix },
    uAmbient: { value: new THREE.Color(0.3, 0.3, 0.3) },
    uSun: { value: new THREE.Color(0.5, 0.5, 0.5) },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uWind: { value: new THREE.Vector3(...resolved.wind) },
    uHeights: { value: new THREE.Vector3(...resolved.heights) },
    uDense: { value: new THREE.Vector3(...resolved.dense) },
    uBreak: { value: new THREE.Vector2(...resolved.breakup) },
    uGlow: { value: resolved.glow },
    uLine: { value: resolved.line },
    uRamp: { value: resolved.ramp },
    uBlend: { value: resolved.blend },
    uLean: { value: resolved.lean },
  };

  return {
    uniforms,
    options: resolved,
    get nights() {
      return grid.nights;
    },
    get any() {
      return grid.any;
    },
    fogTop(x, z, reach = 0) {
      return grid.fogTop(x, z, reach);
    },
    pass(camera, depth) {
      const p = new HexFogPass(camera, depth, uniforms, resolved.scale);
      p.enabled = p.wanted = grid.any;
      passes.push(p);
      return p;
    },
    set(nights = new Map()) {
      grid.set(nights);
    },
    spread(nights, spreadOptions) {
      grid.spread(nights, spreadOptions);
    },
    surge(key) {
      grid.surge(key);
    },
    light({ sun, ambient, toSun }) {
      if (sun) uniforms.uSun.value.copy(sun);
      if (ambient) uniforms.uAmbient.value.copy(ambient);
      if (toSun) uniforms.uSunDir.value.copy(toSun);
    },
    update(dt) {
      uniforms.uTime.value += dt;
      grid.update(dt);
    },
    dispose() {
      grid.dispose();
      noise.dispose();
      ground.texture.dispose();
      for (const p of passes) p.dispose();
    },
  };
}
