export const countWords = (text: string): number => text.trim().split(/\s+/).filter(Boolean).length;

/**
 * The text cut to at most `max` characters: every whole sentence that fits, or, when even the first runs over,
 * as many whole words as fit and "…". A text within the limit comes back unchanged.
 */
export function cutAtSentence(text: string, max: number): string {
  const whole = text.trim();
  if (whole.length <= max) return whole;
  let kept = "";
  for (const sentence of whole.match(/[^.!?…]+(?:[.!?…]+["'”’)\]]*|$)\s*/g) ?? []) {
    if ((kept + sentence).trimEnd().length > max) break;
    kept += sentence;
  }
  if (kept.trim()) return kept.trim();
  return `${whole.slice(0, max - 1).replace(/\s+\S*$/, "")}…`;
}
