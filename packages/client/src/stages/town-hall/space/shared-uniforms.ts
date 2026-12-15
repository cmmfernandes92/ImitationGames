import { Color, Vector2, Vector4, type IUniform, type Texture } from 'three';
import { createCombTexture } from './textures/comb-texture.ts';
import { createGlyphAtlas } from './textures/glyph-atlas.ts';
import { createNoiseTexture } from './textures/noise-texture.ts';

/**
 * Uniforms every part of the space reads from the same objects, so one write
 * per frame reaches every shader: the scene clock, the glitch, the haze, and
 * the two textures.
 */
export interface SharedUniforms {
  /** Scene time in seconds. The only clock a shader may read. */
  uTime: IUniform<number>;
  /** 0..1: how hard the space is glitching right now. */
  uGlitch: IUniform<number>;
  /** 0..1: how much of the space is in flux (mid-transition). */
  uFlux: IUniform<number>;
  uHazeColor: IUniform<Color>;
  uHazeDensity: IUniform<number>;
  /** The host speaking: x = seconds since the host began, y = how strongly (0 when the host has not). */
  uVoice: IUniform<Vector2>;
  /** 0..1: the host's silence. The space holds still and dims a little. */
  uHush: IUniform<number>;
  /** 1 normally, -1 while the floor's reflection is drawn: the mirrored view flips which faces count as front. */
  uFacing: IUniform<number>;
  /** Drawing buffer size in pixels, for shaders that read screen-space textures. */
  uResolution: IUniform<Vector2>;
  tNoise: IUniform<Texture>;
  tGlyphs: IUniform<Texture>;
  /** Light as seen through a comb: upright hairs of light (textures/comb-texture.ts). */
  tComb: IUniform<Texture>;
  /** The light standing in the space, with nothing in front of it (space/light/back-light.ts). Matter shows it through itself. */
  tBack: IUniform<Texture | null>;
  /** How to find a fragment in `tBack`: xy = 1 / the size of the buffer being drawn, z and w = scale and offset of v (the mirrored pass flips it). */
  uBack: IUniform<Vector4>;
  /** 0..1: how much light matter lets through. 0 while `tBack` does not belong to the view being drawn. */
  uTransmit: IUniform<number>;
}

export function createSharedUniforms(): SharedUniforms {
  return {
    uTime: { value: 0 },
    uGlitch: { value: 0 },
    uFlux: { value: 0 },
    uHazeColor: { value: new Color(0.012, 0.006, 0.042) },
    uHazeDensity: { value: 0.008 },
    uVoice: { value: new Vector2(0, 0) },
    uHush: { value: 0 },
    uFacing: { value: 1 },
    uResolution: { value: new Vector2(1, 1) },
    tNoise: { value: createNoiseTexture() },
    tGlyphs: { value: createGlyphAtlas() },
    tComb: { value: createCombTexture() },
    tBack: { value: null },
    uBack: { value: new Vector4(1, 1, 1, 0) },
    uTransmit: { value: 1 },
  };
}
