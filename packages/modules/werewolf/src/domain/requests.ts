import { BID_MAX, BID_MIN, type CapPosition, type RequestSpec, type Schema, type SeatId } from "@ig/core/domain";
import { z } from "zod";
import { ROLE_IDS } from "./roles.ts";
import { countWords, cutAtSentence } from "./words.ts";

const MAX_TEXT = 1200;
const RETRY_WORDS = 180;
const MAX_REASONING = 4000;

/** Written by scripted and human seats only; AI seats never get a reasoning field (ADR 23). */
const reasoning = z.string().max(MAX_REASONING).optional();
/**
 * The limit is never in the first request, where it would read as a target: a seat hears it only when its answer
 * ran over. In words, because models can't count characters; 180 words stay within `MAX_TEXT`.
 */
const tooLong = (text: unknown) => `too long, at ${countWords(String(text))} words. Say it in at most ${RETRY_WORDS} words`;
const spoken = z
  .string()
  .trim()
  .min(1)
  .max(MAX_TEXT, { error: (issue) => tooLong(issue.input) });
/** An optional field some models fill with null instead of leaving it out. */
const optional = <T extends z.ZodType>(field: T) => z.preprocess((value) => value ?? undefined, field.optional());
const aside = z.string().max(MAX_TEXT);

export const SPEECH_INTENTS = ["accuse", "defend", "claim", "question", "agree", "other"] as const;

// Schemas are built once; per-request limits (which seats may be named) are checked on top.
const wolfMessageSchema = z.object({ reasoning, text: spoken });
const jesterPlanSchema = z.object({ reasoning, text: spoken });
const nightActionSchema = z.object({ reasoning, target: z.string(), aside });
/** `confessional`: the seat asks for a confessional before its speech (ADR 23). Human seats never ask. */
const bidSchema = z.object({ bid: z.number().int().min(BID_MIN).max(BID_MAX), reason: z.string().max(MAX_TEXT), confessional: optional(z.boolean()) });
const confessionalSchema = z.object({ text: spoken });
const speechSchema = z.object({
  reasoning,
  intent: z.enum(SPEECH_INTENTS),
  accusing: optional(z.string()),
  mentions: z.array(z.string()).max(32),
  claimedRole: optional(z.enum(ROLE_IDS)),
  text: spoken,
});
const voteSchema = z.object({ reasoning, target: z.string(), text: spoken });
const lastWordsSchema = z.object({ reasoning, text: spoken });

/** Each request kind's answer shape, before per-request checks. The prompt kit's JSON schemas mirror these. */
export const ANSWER_SCHEMAS = {
  "jester-plan": jesterPlanSchema,
  "wolf-message": wolfMessageSchema,
  kill: nightActionSchema,
  inspect: nightActionSchema,
  protect: nightActionSchema,
  bid: bidSchema,
  speech: speechSchema,
  vote: voteSchema,
  "last-words": lastWordsSchema,
  confessional: confessionalSchema,
} as const;

export type RequestKind = keyof typeof ANSWER_SCHEMAS;

export type JesterPlanAnswer = z.output<typeof jesterPlanSchema>;
export type WolfMessageAnswer = z.output<typeof wolfMessageSchema>;
export type NightActionAnswer = z.output<typeof nightActionSchema>;
export type BidAnswer = z.output<typeof bidSchema>;
export type SpeechAnswer = z.output<typeof speechSchema>;
export type VoteAnswer = z.output<typeof voteSchema>;
export type LastWordsAnswer = z.output<typeof lastWordsSchema>;
export type ConfessionalAnswer = z.output<typeof confessionalSchema>;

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

/** A spoken request's checks: on the repair attempt a text that is still too long is cut at its last full sentence. */
function spokenChecks<A>(schema: Schema<A>): Pick<RequestSpec<A>, "schema" | "repairSchema"> {
  return {
    schema,
    repairSchema: {
      safeParse(input) {
        const text = (input as { text?: unknown } | null | undefined)?.text;
        return schema.safeParse(typeof text === "string" ? { ...(input as object), text: cutAtSentence(text, MAX_TEXT) } : input);
      },
    },
  };
}

const offered = (options: readonly SeatId[], field: string, value: string | undefined): Issue[] =>
  value === undefined || options.includes(value) ? [] : [{ path: [field], message: "must be one of the offered options" }];

/** WW1-JESTER-2 */
export function jesterPlanRequest(): RequestSpec<JesterPlanAnswer> {
  return { kind: "jester-plan", ...spokenChecks(jesterPlanSchema), fallback: () => ({ reasoning: "", text: "…" }) };
}

export function wolfMessageRequest(cap: CapPosition): RequestSpec<WolfMessageAnswer> {
  return { kind: "wolf-message", ...spokenChecks(wolfMessageSchema), cap, fallback: () => ({ reasoning: "", text: "…" }) };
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

/** WW1-NIGHT-6 */
export function protectRequest(options: readonly SeatId[]): RequestSpec<NightActionAnswer> {
  return {
    kind: "protect",
    schema: constrained(nightActionSchema, (a) => offered(options, "target", a.target)),
    options,
    fallback: (shuffled) => ({ reasoning: "", target: shuffled[0] as SeatId, aside: "" }),
  };
}

/** WW1-DAY-2 */
export function bidRequest(cap: CapPosition): RequestSpec<BidAnswer> {
  return { kind: "bid", schema: bidSchema, cap, fallback: () => ({ bid: BID_MIN, reason: "" }) };
}

/**
 * WW1-DAY-5: a granted confessional, right before the seat's speech (ADR 23). A fallback is never
 * shown: the phase skips the confessional if the seat couldn't answer.
 */
export function confessionalRequest(): RequestSpec<ConfessionalAnswer> {
  return { kind: "confessional", ...spokenChecks(confessionalSchema), fallback: () => ({ text: "…" }) };
}

/** WW1-DAY-4: a form plus the spoken text. `others` are the seats a speaker may accuse. */
export function speechRequest(
  seats: readonly SeatId[],
  others: readonly SeatId[],
  cap?: CapPosition,
): RequestSpec<SpeechAnswer> {
  return {
    kind: "speech",
    ...spokenChecks(
      constrained(speechSchema, (a) => [
        ...offered(others, "accusing", a.accusing),
        ...a.mentions.flatMap((m, i) => offered(seats, `mentions.${i}`, m)),
      ]),
    ),
    ...(cap ? { cap } : {}),
    fallback: () => ({ reasoning: "", intent: "other", mentions: [], text: "…" }),
  };
}

/** The vote for no exile (WW1-VOTE-1). Never a seat id: seat ids are module-chosen slugs, and none is "nobody". */
export const NOBODY = "nobody";

/** WW1-VOTE-1: `targets` are the seats a voter may name; voting for nobody is always offered too. */
export function voteRequest(targets: readonly SeatId[]): RequestSpec<VoteAnswer> {
  const options = [...targets, NOBODY];
  return {
    kind: "vote",
    ...spokenChecks(constrained(voteSchema, (a) => offered(options, "target", a.target))),
    options,
    // A vote that can't be answered is a vote for nobody, never a random player (docs/games/werewolf/design.md).
    // Night actions keep a random target: the rules require one.
    fallback: () => ({ reasoning: "", target: NOBODY, text: "…" }),
  };
}

/** WW1-LAST-1 */
export function lastWordsRequest(): RequestSpec<LastWordsAnswer> {
  return { kind: "last-words", ...spokenChecks(lastWordsSchema), fallback: () => ({ reasoning: "", text: "…" }) };
}
