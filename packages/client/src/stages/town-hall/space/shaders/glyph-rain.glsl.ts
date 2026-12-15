import { GLYPH_GRID } from '../textures/glyph-atlas.ts';

/**
 * Code falling in columns. Needs COMMON_GLSL and `uniform sampler2D tGlyphs`.
 * `cells` counts glyph cells: x picks the column, y climbs the rows. `density`
 * is the share of columns that carry code. Returns x = light of the glyph
 * strokes, y = how close this cell is to a drop's head (the head burns white,
 * its trail cools to violet above it).
 *
 * The cells are meant to be small: a few pixels each, so the code reads as a
 * fine dotted grain in a streak of light and a character is rarely legible.
 */
export const GLYPH_RAIN_GLSL = /* glsl */ `
vec2 glyphRain(vec2 cells, float seed, float time, float density) {
  // Taken before any branch: derivatives are undefined inside one.
  vec2 gx = dFdx(cells) / ${GLYPH_GRID}.0;
  vec2 gy = dFdy(cells) / ${GLYPH_GRID}.0;
  vec2 id = floor(cells);
  float column = hash21(vec2(id.x, seed * 97.0 + 3.0));
  if (column > density) return vec2(0.0);
  vec2 f = fract(cells);
  float speed = mix(4.0, 16.0, hash11(column * 41.7));
  float gap = mix(40.0, 150.0, hash11(column * 13.3));
  // 0 at a drop's head, climbing to 1 just under the next drop.
  float behind = fract((id.y + time * speed) / gap + column * 7.0);
  float trail = fallOff(0.0, 0.7, behind);
  trail *= trail;
  float head = fallOff(0.0, 3.0 / gap, behind);

  // Not every cell holds a glyph: the column is a dotted line, not a ribbon.
  float held = step(0.38, hash21(id + 9.0));
  // A glyph mostly stays what it is while the light passes; now and then it is rewritten.
  float rewrite = floor(time * mix(0.4, 2.5, hash21(id + 5.0)) + column * 9.0);
  float g = floor(hash21(id + rewrite * 17.0) * ${GLYPH_GRID * GLYPH_GRID}.0);
  vec2 cell = vec2(mod(g, ${GLYPH_GRID}.0), floor(g / ${GLYPH_GRID}.0));
  vec2 uv = (cell + clamp(f, 0.03, 0.97)) / ${GLYPH_GRID}.0;
  // Explicit gradients: the uv jumps between cells, and automatic mip selection would draw seams there.
  float stroke = textureGrad(tGlyphs, uv, gx, gy).r;

  return vec2(stroke * held * (0.10 + trail), head);
}
`;
