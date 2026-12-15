/** Words in a text: runs of non-space characters. */
export function countWords(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

/**
 * The text cut to at most `max` words (TH-WORDS-1): every whole sentence that fits, or, when even the first
 * sentence runs over, its first `max` words and "…". A text within the limit comes back unchanged.
 */
export function cutAtSentence(text: string, max: number): string {
  if (countWords(text) <= max) return text;
  const sentences = text.match(/[^.!?…]+(?:[.!?…]+["'”’)\]]*|$)\s*/g) ?? [text];
  let kept = "";
  for (const sentence of sentences) {
    if (countWords(kept + sentence) > max) break;
    kept += sentence;
  }
  if (kept.trim()) return kept.trim();
  return `${text.split(/\s+/).filter(Boolean).slice(0, max).join(" ")}…`;
}
