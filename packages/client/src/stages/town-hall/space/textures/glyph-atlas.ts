import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace } from 'three';

/** The atlas is GLYPH_GRID x GLYPH_GRID cells. The shaders read the same number. */
export const GLYPH_GRID = 8;

const CELL = 64;

/**
 * What the code is written in: digits and hex, operators, and a few box
 * glyphs, as on the reference board's CODE swatch. No readable words.
 */
const GLYPHS = '0123456789ABCDEF01010110:;.=+-<>|[]{}/\\*#%&?!^~_"\'()$@' + '▯▮◇╎┆░▪▫◦∴∷≡';

/** White glyphs on black, one per cell, mip-mapped so far columns shimmer instead of sparkling. */
export function createGlyphAtlas(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = GLYPH_GRID * CELL;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `600 ${CELL * 0.72}px "SF Mono", Menlo, Consolas, monospace`;
  const glyphs = Array.from(GLYPHS);
  for (let i = 0; i < GLYPH_GRID * GLYPH_GRID; i++) {
    const glyph = glyphs[i % glyphs.length]!;
    const x = (i % GLYPH_GRID) * CELL + CELL / 2;
    const y = Math.floor(i / GLYPH_GRID) * CELL + CELL / 2;
    ctx.fillText(glyph, x, y + CELL * 0.04, CELL * 0.8);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = NoColorSpace;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = true;
  return texture;
}
