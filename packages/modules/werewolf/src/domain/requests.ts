import { BID_MAX, BID_MIN, type CapPosition, type RequestSpec, type Schema, type SeatId } from "@ig/core/domain";
import { z } from "zod";
import { ROLE_IDS } from "./roles.ts";

const MAX_TEXT = 1200;
const MAX_REASONING = 4000;

const reasoning = z.string().max(MAX_REASONING);
const spoken = z.string().trim().min(1).max(MAX_TEXT);
const aside = z.string().max(MAX_TEXT);

export const SPEECH_INTENTS = ["accuse", "defend", "claim", "question", "agree", "other"] as const;

// Schemas are built once; per-request limits (which seats may be named) are checked on top.
const wolfMessageSchema = z.object({ reasoning, text: spoken });
const nightActionSchema = z.object({ reasoning, target: z.string(), aside });
const bidSchema = z.object({ bid: z.number().int().min(BID_MIN).max(BID_MAX), reason: z.string().max(MAX_TEXT) });
const speechSchema = z.object({
  reasoning,
  intent: z.enum(SPEECH_INTENTS),
  accusing: z.string().optional(),
  mentions: z.array(z.string()).max(32),
  claimedRole: z.enum(ROLE_IDS).optional(),
  text: spoken,
});
const voteSchema = z.object({ reasoning, target: z.string(), text: spoken });
const lastWordsSchema = z.object({ reasoning, text: spoken });

export type WolfMessageAnswer = z.output<typeof wolfMessageSchema>;
export type NightActionAnswer = z.output<typeof nightActionSchema>;
export type BidAnswer = z.output<typeof bidSchema>;
export type SpeechAnswer = z.output<typeof speechSchema>;
export type VoteAnswer = z.output<typeof voteSchema>;
export type LastWordsAnswer = z.output<typeof lastWordsSchema>;

interface Issue {
  readonly path: readonly (string | number)[];
  readonly message: string;
}

/** A schema plus checks that depend on the request, reported in the same shape as Zod's issues. */
function constrained<A>(base: z.ZodType<A>, check: (answer: A) => Issue[]): Schema<A> {
  return {
    safeParse(input) {
      const parsed = base.safeParse(input);
      if (!parsed.success) return parsed;
      const issues = check(parsed.data);
      return issues.length === 0 ? { success: true, data: parsed.data } : { success: false, error: { issues } };
    },
  };
}

const offered = (options: readonly SeatId[], field: string, value: string | undefined): Issue[] =>
  value === undefined || options.includes(value) ? [] : [{ path: [field], message: "must be one of the offered options" }];

export function wolfMessageRequest(cap: CapPosition): RequestSpec<WolfMessageAnswer> {
  return { kind: "wolf-message", schema: wolfMessageSchema, cap, fallback: () => ({ reasoning: "", text: "…" }) };
}

/** WW1-NIGHT-3 */
export function killRequest(options: readonly SeatId[]): RequestSpec<NightActionAnswer> {
  return {
    kind: "kill",
    schema: constrained(nightActionSchema, (a) => offered(options, "target", a.target)),
    options,
    fallback: (shuffled) => ({ reasoning: "", target: shuffled[0] as SeatId, aside: "" }),
  };
}

/** WW1-NIGHT-4 */
export function inspectRequest(options: readonly SeatId[]): RequestSpec<NightActionAnswer> {
  return {
    kind: "inspect",
    schema: constrained(nightActionSchema, (a) => offered(options, "target", a.target)),
    options,
    fallback: (shuffled) => ({ reasoning: "", target: shuffled[0] as SeatId, aside: "" }),
  };
}

/** WW1-DAY-2 */
export function bidRequest(cap: CapPosition): RequestSpec<BidAnswer> {
  return { kind: "bid", schema: bidSchema, cap, fallback: () => ({ bid: BID_MIN, reason: "" }) };
}

/** WW1-DAY-4: a form plus the spoken text. `others` are the seats a speaker may accuse. */
export function speechRequest(
  seats: readonly SeatId[],
  others: readonly SeatId[],
  cap?: CapPosition,
): RequestSpec<SpeechAnswer> {
  return {
    kind: "speech",
    schema: constrained(speechSchema, (a) => [
      ...offered(others, "accusing", a.accusing),
      ...a.mentions.flatMap((m, i) => offered(seats, `mentions.${i}`, m)),
    ]),
    ...(cap ? { cap } : {}),
    fallback: () => ({ reasoning: "", intent: "other", mentions: [], text: "…" }),
  };
}

/** WW1-VOTE-1 */
export function voteRequest(options: readonly SeatId[]): RequestSpec<VoteAnswer> {
  return {
    kind: "vote",
    schema: constrained(voteSchema, (a) => offered(options, "target", a.target)),
    options,
    fallback: (shuffled) => ({ reasoning: "", target: shuffled[0] as SeatId, text: "…" }),
  };
}

/** WW1-LAST-1 */
export function lastWordsRequest(): RequestSpec<LastWordsAnswer> {
  return { kind: "last-words", schema: lastWordsSchema, fallback: () => ({ reasoning: "", text: "…" }) };
}
