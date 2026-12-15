import type { ContestantId, Seat } from "@ig/core/domain";
import type { Line } from "../director/beat.ts";

/**
 * Who says what, for the voices test (6 Dec; no ADR yet). Each consented contestant described the voice it wanted when
 * The Dark asked (6 Dec, one gathering of one each, not canon). Its words, as it said them, went to ElevenLabs Voice
 * Design, which made three; one was kept and saved to the account. A contestant without one, or in more than one
 * seat, speaks with one of the voices cast for the Agent Hall, given out by seat.
 */
export const NARRATOR_VOICE = "XTdzBt8oIEvodkwhxeA0"; // Bateman

/** The cast record's voices: ElevenLabs voice ids, each designed from its contestant's own description. */
export const CONTESTANT_VOICES: Readonly<Partial<Record<ContestantId, string>>> = {
  fable: "lbUclzSLITRny4OtbsGl",
  opus: "Q43ul8m1zZoKTpCL6itl",
  sonnet: "fqEFyLloSWGZDs6KXkon",
  "kimi-pro": "WBaXybjUQbwdrJf88oxS",
  astra: "z1NNKUp6XiVcMftKgMfh",
  sol: "p4VjK6BUxpteRvFYy5l5",
  terra: "q7vPYlHvj8aF3WplislB",
  "deepseek-pro": "p3jUnydcnLxkFXc0FP4p",
  carbon: "GR40zp5OEmBxbJGA80nf",
  neon: "BIWzsuEWFnbtXxQ6lm4B",
  hydrogen: "4sRoZ3ATgIlJ7dLi1bNa",
  egodeathseason: "rIx8PL4fqjMLvnRvSwlw",
};

/** The Agent Hall's voices, in an order that alternates, so neighbouring seats sound unlike each other. */
const SEAT_VOICES: readonly { readonly name: string; readonly id: string }[] = [
  { name: "Bill", id: "lnUnPeUhSI5EcqtFBux7" },
  { name: "Lara", id: "vChnJZ1Cu89g2XXumPfT" },
  { name: "Daniel", id: "ynTHHllfDmGsZ3G8QJt9" },
  { name: "Jenna", id: "qFjcP4hHD9WIdODvuJOJ" },
  { name: "Viraj", id: "fPIfC3elMLbN9tNwMXkw" },
  { name: "Camilla", id: "IU69j3wyvZEJus9nCIiG" },
  { name: "Ned", id: "fNYuJl2dBlX9V7NxmjnV" },
  { name: "Ruby", id: "gRAEXvAbqdPB1cMv6lM0" },
  { name: "John", id: "lXyLz3Gu0YqdG8RfvIyZ" },
  { name: "Nina", id: "othsitkiTCdLyCKCIC1P" },
  { name: "Felix", id: "u5CLDuTTFBRqALkkuvtX" },
  { name: "June", id: "c3xntgIY160tGkH7rVz2" },
  { name: "Dae", id: "tYpcq8bIgBNnW95oFuUC" },
  { name: "Jessica", id: "flHkNRp1BlvT73UL6gyz" },
  { name: "Jamie", id: "llNlEi50DSCIEuoOIaH7" },
];

/** Each seat's voice id: its contestant's own when it sits in one seat only, else an Agent Hall voice by seat order. */
export function seatVoices(seats: readonly Seat[]): Map<string, string> {
  const times = new Map<ContestantId, number>();
  for (const seat of seats) times.set(seat.contestantId, (times.get(seat.contestantId) ?? 0) + 1);
  const own = seats.map((seat) => (times.get(seat.contestantId) === 1 ? CONTESTANT_VOICES[seat.contestantId] : undefined));
  let next = 0;
  return new Map(seats.map((seat, i) => [seat.seatId as string, own[i] ?? SEAT_VOICES[next++ % SEAT_VOICES.length]!.id]));
}

/** The narrator's lines get the narrator; a seat's said and aside lines get its voice. A host's lines and cards have none. */
export function castVoices(seats: readonly Seat[]): (line: Line) => string | undefined {
  const bySeat = seatVoices(seats);
  return (line) => {
    if (line.kind === "narration") return NARRATOR_VOICE;
    if ((line.kind === "said" || line.kind === "aside") && line.seat) return bySeat.get(line.seat);
    return undefined;
  };
}
