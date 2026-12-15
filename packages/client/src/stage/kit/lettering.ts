/* ------------------------------------------------------------------ *
 * The lettering: the one typeface words are written in when they are
 * part of a place (a nameplate), not of the overlay. Letters cut like
 * runes, but plain enough to read at a glance.
 *
 * The face is Caesar Dressing, by Open Window, under the SIL Open Font
 * License 1.1 (fonts/OFL.txt). It ships with the client: nothing is
 * fetched from anywhere else.
 * ------------------------------------------------------------------ */

type Ctx = CanvasRenderingContext2D;

const FAMILY = "Caesar Dressing";
const FILE = new URL("./fonts/caesar-dressing-latin-400-normal.woff2", import.meta.url).href;

let loading: Promise<void> | undefined;

/**
 * Resolves once the lettering can be drawn with. It never rejects: if the face can't be loaded, words
 * are written in the fallback and a warning says so.
 */
export function letteringReady(): Promise<void> {
  loading ??= (async () => {
    try {
      const face = new FontFace(FAMILY, `url(${FILE})`);
      await face.load();
      document.fonts.add(face);
    } catch (error) {
      console.warn("the lettering could not be loaded; nameplates fall back to a plain face:", error);
    }
  })();
  return loading;
}

/** The canvas font for letters `size` pixels tall (their em). */
export const letteringFont = (size: number): string => `${size}px "${FAMILY}", Georgia, serif`;

/** How wide `text` is in the context's font, with `tracking` pixels of air between letters. */
export function letteringWidth(ctx: Ctx, text: string, tracking: number): number {
  let width = 0;
  for (const letter of text) width += ctx.measureText(letter).width + tracking;
  return Math.max(0, width - tracking);
}

/** Writes `text` from x, on the baseline y, letter by letter with `tracking` pixels between them. */
export function writeLettering(ctx: Ctx, text: string, x: number, y: number, tracking: number): void {
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  let at = x;
  for (const letter of text) {
    ctx.fillText(letter, at, y);
    at += ctx.measureText(letter).width + tracking;
  }
}
