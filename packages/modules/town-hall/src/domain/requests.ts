import type { HostSpec, RequestSpec, SeatId } from "@ig/core/domain";
import { z } from "zod";

/** Long enough for any answer the word limit could cut: the cut is the module's, not the schema's. */
const MAX_TEXT = 12_000;

/**
 * A seat's turn to speak (TH-SPEAK-1). Empty text is a silence (TH-SPEAK-2). `mentions` is asked for, but words
 * without it still count: nobody's turn is lost over a list.
 */
const speakSchema = z.object({ text: z.string().max(MAX_TEXT), mentions: z.array(z.string()).max(64).default([]) });
export type SpeakAnswer = z.infer<typeof speakSchema>;

/** Each request kind's answer shape. The prompt kit's JSON schemas mirror these. */
export const ANSWER_SCHEMAS = { speak: speakSchema } as const;
export type RequestKind = keyof typeof ANSWER_SCHEMAS;

/** The seat's turn. The fallback is never a silence: the phase marks it as an answer that didn't come through. */
export function speakRequest(): RequestSpec<SpeakAnswer> {
  return { kind: "speak", schema: speakSchema, fallback: () => ({ text: "", mentions: [] }) };
}

/** What the host may answer when asked what comes next (TH-FLOOR-1). */
export type HostNext = { readonly do: "say"; readonly text: string } | { readonly do: "floor"; readonly seat: SeatId } | { readonly do: "close" };

/** The host's choice of what comes next, among the speaking seats (TH-FLOOR-1, TH-LISTEN-1). */
export function nextRequest(seats: readonly SeatId[]): HostSpec<HostNext> {
  const schema =
    seats.length > 0
      ? z.discriminatedUnion("do", [
          z.object({ do: z.literal("say"), text: z.string().trim().min(1).max(MAX_TEXT) }).strict(),
          z.object({ do: z.literal("floor"), seat: z.enum(seats as [string, ...string[]]) }).strict(),
          z.object({ do: z.literal("close") }).strict(),
        ])
      : z.discriminatedUnion("do", [
          z.object({ do: z.literal("say"), text: z.string().trim().min(1).max(MAX_TEXT) }).strict(),
          z.object({ do: z.literal("close") }).strict(),
        ]);
  return { kind: "next", schema, options: seats };
}

/** A command the host sends unprompted (TH-FLOOR-3). Anything else is ignored. */
export type HostCommand = { readonly do: "close" } | { readonly do: "switch"; readonly to: "moderated" };

const commandSchema = z.discriminatedUnion("do", [
  z.object({ do: z.literal("close") }).strict(),
  z.object({ do: z.literal("switch"), to: z.literal("moderated") }).strict(),
]);

export function parseCommand(input: unknown): HostCommand | undefined {
  const parsed = commandSchema.safeParse(input);
  return parsed.success ? parsed.data : undefined;
}
