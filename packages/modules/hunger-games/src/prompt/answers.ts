import type { JsonSchema } from "@ig/core/application";
import { capital } from "../domain/board.ts";
import type { RequestKind } from "../domain/requests.ts";
import { SEEN } from "./words.ts";

const object = (properties: Record<string, unknown>): JsonSchema => ({ type: "object", properties, required: Object.keys(properties), additionalProperties: false });

/** Every request kind's answer schema, fixed for the whole match (ADR 21): what is legal today is checked on top (ADR 8). */
export const ANSWERS: Readonly<Record<RequestKind, JsonSchema>> = {
  talk: object({
    speech: { type: "string", description: `What you say (or whisper): ${SEEN.speech}.` },
    whisperTo: { anyOf: [{ type: "string" }, { type: "null" }], description: `${capital(SEEN.whisperTo)}.` },
    aside: { type: "string", description: `${capital(SEEN.aside)}.` },
  }),
  orders: object({
    move: { type: "string", description: "One move id, exactly as given." },
    action: { type: "string", description: "One action id allowed with that move, exactly as given." },
    itemUses: { type: "array", items: { type: "string" }, description: "Item-use ids, exactly as given, each item at most once; an empty list is fine." },
    aside: { type: "string", description: `${capital(SEEN.aside)}.` },
  }),
  loot: object({
    choice: { type: "string", description: "One option id, exactly as given." },
    aside: { type: "string", description: `${capital(SEEN.aside)}.` },
  }),
};
