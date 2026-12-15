/**
 * Captions for a voiced line, like film subtitles: the line is cut into pieces of at most two lines each, shown one
 * after another as the voice reaches them. And the words as a voice should say them.
 */

/** Characters a caption may hold: two lines of a film subtitle, about 42 a line. */
export const CAPTION_CHARACTERS = 84;

/**
 * A line cut into captions of at most `max` characters: at sentence ends where it can, then at clause marks, then
 * between words in pieces of about equal length (so no caption is left with one word). Short sentences share a caption.
 * Every word is kept, in order.
 */
export function captionChunks(text: string, max = CAPTION_CHARACTERS): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  if (clean.length <= max) return [clean];
  const sentences = clean.split(/(?<=[.!?…]["”’)]?)\s+/);
  const pieces = sentences.flatMap((sentence) => (sentence.length <= max ? [sentence] : clauses(sentence, max)));
  return pack(pieces, max);
}

/** A sentence too long for one caption, cut at commas, semicolons, colons and dashes, then between words. */
function clauses(sentence: string, max: number): string[] {
  const parts = sentence.split(/(?<=[,;:—–])\s+/).flatMap((part) => (part.length <= max ? [part] : evenly(part, max)));
  return pack(parts, max);
}

/** Joins neighbouring pieces while they fit in one caption. */
function pack(pieces: readonly string[], max: number): string[] {
  const out: string[] = [];
  for (const piece of pieces) {
    const last = out[out.length - 1];
    if (last !== undefined && last.length + 1 + piece.length <= max) out[out.length - 1] = `${last} ${piece}`;
    else out.push(piece);
  }
  return out;
}

/** Text with no break marks cut between words into the fewest pieces that fit, all of about the same length. */
function evenly(text: string, max: number): string[] {
  const words = text.split(" ");
  const count = Math.ceil(text.length / max);
  const target = text.length / count;
  const out: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (current && (next.length > max || (current.length >= target && out.length < count - 1))) {
      out.push(current);
      current = word;
    } else current = next;
  }
  if (current) out.push(current);
  return out;
}

const SMALL = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const numberWords = (n: number): string => (n < 20 ? (SMALL[n] as string) : `${TENS[Math.floor(n / 10)]}${n % 10 ? `-${SMALL[n % 10]}` : ""}`);

/**
 * The words as a voice should say them: no markdown, brackets or quote marks (apostrophes stay), dashes as pauses,
 * shouted words in plain case (so "NEVER" is said, not spelled; short acronyms stay), and small numbers as words
 * ("Haiku 2" is "Haiku two"). The fast voice models don't normalise text themselves.
 */
export function speakable(text: string): string {
  return text
    .replace(/\b[A-Z]{4,}\b/g, (word) => word.toLowerCase())
    .replace(/[*`#]+/g, "")
    .replace(/(?<!\w)_+|_+(?!\w)/g, "")
    .replace(/[[\]{}]/g, "")
    .replace(/["“”«»]/g, "")
    .replace(/(^|[\s(])['‘]([^'‘’]+?)['’](?=[\s.,!?:;)]|$)/g, "$1$2")
    .replace(/\s*(?:—|–|--)\s*/g, ", ")
    .replace(/\s&\s/g, " and ")
    .replace(/(?<![\d:.,])\b\d{1,2}\b(?![:.,]\d)/g, (digits) => numberWords(Number(digits)))
    .replace(/\s+/g, " ")
    .replace(/\s+([.,!?;:])/g, "$1")
    .replace(/,\s*([,.!?])/g, "$1")
    .replace(/^[,\s]+/, "")
    .trim();
}
