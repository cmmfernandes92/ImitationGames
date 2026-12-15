import { distance } from "../domain/board.ts";

/** Wording every part of the prompt shares, so the log, the status and the requests say things the same way. */

/**
 * Who sees each kind of text, worded once so every request says the same (principle 7). What tributes say and do
 * is private during the match and opens after it, so those labels say "during the match"; asides say "never"
 * (HG1-END-4, ADR 27).
 */
export const SEEN = {
  aside: "one short line to the audience, like a confessional; no tribute ever sees it, you included. May be empty",
  speech:
    "said out loud: heard by everyone in your conversation and the audience during the match. Whispered: heard only by that tribute and the audience during the match. Empty = silence",
  whisperTo: "the name of one tribute on your hex to whisper to, or null to speak out loud",
  orders: "secret during the match: only you and the audience see your orders; the others see only what happens",
  choice: "seen by you and the audience during the match; anyone who saw the kill sees what you take",
} as const;

/** "a knife", "an armour". */
export const article = (kind: string): string => `${/^[aeiou]/.test(kind) ? "an" : "a"} ${kind}`;

/** How far a hex is, in steps, never by compass: "in your hex", "1 step away". */
export function away(from: string, to: string): string {
  const d = distance(from, to);
  return d === 0 ? "in your hex" : `${d} step${d > 1 ? "s" : ""} away`;
}
