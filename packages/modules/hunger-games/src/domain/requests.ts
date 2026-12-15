import type { CapPosition, RequestSpec, Schema } from "@ig/core/domain";
import { z } from "zod";
import type { LegalLoot, LegalOrders } from "./briefing.ts";
import { validateOrders } from "./legal.ts";
import type { OrdersDecision } from "./types.ts";

/**
 * The three things a tribute is asked (ADR 8). Each answer shape is fixed for the episode (the prompt
 * kit's JSON schemas mirror these); what is legal today is checked on top, per request, and a
 * rejected answer gets one repair attempt with the reason, then the fallback.
 */

const MAX_TEXT = 4000;
/** Written by scripted and human seats only; AI seats never get a reasoning field (ADR 23). */
const reasoning = z.string().max(MAX_TEXT).optional();
/** Missing or null is taken as empty, as a model that leaves it out means nothing by it. */
const aside = z.string().max(MAX_TEXT).nullish().transform((v) => v ?? "");

const talkSchema = z.object({
  reasoning,
  /** What it says or whispers; empty is silence. */
  speech: z.string().max(MAX_TEXT),
  /** A tribute's name, or null to speak out loud. */
  whisperTo: z.string().nullable().default(null),
  aside,
});
const ordersSchema = z.object({
  reasoning,
  move: z.string(),
  action: z.string(),
  itemUses: z.array(z.string()).default([]),
  aside,
});
const lootSchema = z.object({ reasoning, choice: z.string(), aside });

/** Each request kind's answer shape, before per-request checks. */
export const ANSWER_SCHEMAS = { talk: talkSchema, orders: ordersSchema, loot: lootSchema } as const;
export type RequestKind = keyof typeof ANSWER_SCHEMAS;

export type TalkAnswer = z.output<typeof talkSchema>;
export type OrdersAnswer = z.output<typeof ordersSchema>;
export type LootAnswer = z.output<typeof lootSchema>;

/** A schema with a check of today's legality on top: the check returns why an answer isn't allowed, or null. */
function checked<A>(base: z.ZodType<A>, check: (answer: A) => string | null): Schema<A> {
  return base.superRefine((answer, ctx) => {
    const problem = check(answer);
    if (problem) ctx.addIssue({ code: "custom", message: problem });
  }) as unknown as Schema<A>;
}

/** HG1-TALK-1, HG1-TALK-2: one message in a conversation. `whisperTo` names the tributes on its hex, by name. */
export function talkRequest(whisperTo: readonly string[], cap: CapPosition): RequestSpec<TalkAnswer> {
  return {
    kind: "talk",
    schema: checked(talkSchema, (a) => {
      if (!a.whisperTo || whisperTo.includes(a.whisperTo)) return null;
      return `You can't whisper to "${a.whisperTo}". ${whisperTo.length ? `You can whisper to: ${whisperTo.join(", ")}.` : "Nobody is in your hex."} Leave whisperTo null to speak out loud.`;
    }),
    options: whisperTo,
    cap,
    // HG1-TALK-4: still invalid after a repair, the message is skipped.
    fallback: () => ({ speech: "", whisperTo: null, aside: "" }),
  };
}

/** HG1-ORDERS-1..4: today's orders. The fallback is the safe default the phase worked out. */
export function ordersRequest(legal: LegalOrders, fallback: OrdersDecision): RequestSpec<OrdersAnswer> {
  return {
    kind: "orders",
    schema: checked(ordersSchema, (a) => validateOrders(legal, a)),
    // Every list the prompt shows, shuffled per seat and request (ADR 8): moves, then actions, then item uses.
    options: [...legal.moves.map((m) => m.id), ...legal.actions.map((a) => a.id), ...legal.itemUses.map((u) => u.id)],
    fallback: () => ({ ...fallback, itemUses: [...fallback.itemUses], aside: "" }),
  };
}

/** HG1-SPOILS-1: which pod to take from a tribute just killed. Still invalid after a repair, the killer takes nothing. */
export function lootRequest(legal: LegalLoot): RequestSpec<LootAnswer> {
  const ids = legal.options.map((o) => o.id);
  return {
    kind: "loot",
    schema: checked(lootSchema, (a) => (ids.includes(a.choice) ? null : `"${a.choice}" is not one of your options.`)),
    options: ids,
    fallback: () => ({ choice: "decline", aside: "" }),
  };
}
