import type { Line } from "./beat.ts";

/** Reading pace, in characters a second: about 200 words a minute. */
const CHARS_PER_SECOND = 17;
/** A line never flashes by, and never holds the screen for longer than a voiced line may (ADR 24). */
const FLOOR = 2.2;
const CAP = 60;

/** How long a line stays up with no voice: its reading time, with a floor and a cap. Cards hold a fixed time. */
export function readingSeconds(line: Line): number {
  if (line.kind === "card") return 3.2;
  return Math.min(CAP, Math.max(FLOOR, line.text.length / CHARS_PER_SECOND + 0.8));
}
