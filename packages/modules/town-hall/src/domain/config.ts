import { z } from "zod";

/** A gathering (no linked match) or an aftermath (linked to the match it follows), TH-KIND-1. */
export const KINDS = ["gathering", "aftermath"] as const;
export type TownHallKind = (typeof KINDS)[number];

/** How the floor is given: the host chooses (TH-FLOOR-1), or everyone once in order (TH-FLOOR-2). */
export const FLOOR_MODES = ["moderated", "in-turn"] as const;
export type FloorMode = (typeof FLOOR_MODES)[number];

/** The word limit by kind: asked in the request, cut only above `cut` (TH-WORDS-1). An aftermath is one turn about a whole match. */
export const WORDS_BY_KIND: Readonly<Record<TownHallKind, { readonly asked: number; readonly cut: number }>> = {
  gathering: { asked: 100, cut: 150 },
  aftermath: { asked: 200, cut: 300 },
};


const words = z.object({ asked: z.number().int().min(1), cut: z.number().int().min(1) }).strict();

export const configSchema = z
  .object({
    kind: z.enum(KINDS).default("gathering"),
    /** What the host is called in prompts and on screen. Worldbuilding, not software: the composition root names it. */
    hostName: z.string().trim().min(1).default("The host"),
    /** Where they are, in a few words, as the rules say it. */
    place: z.string().trim().min(1).default("a room where everyone present hears everything that is said"),
    /** A first line from the host, before anyone speaks. */
    opening: z.string().trim().min(1).optional(),
    floor: z.enum(FLOOR_MODES).optional(),
    /** In turn: what happens once everyone has spoken. Absent: the town hall closes. */
    then: z.literal("moderated").optional(),
    /** In turn: the speaking order, every speaking seat once. Absent: seat order (excluding listening seats). */
    order: z.array(z.string()).optional(),
    /** Seats present in the hall that hear everything but never speak (TH-LISTEN-1). */
    listening: z.array(z.string()).default([]),
    words: words.optional(),
    budget: z.number().int().min(1).optional(),
    /** Each seat's body, in words (for example its orb's stone), by seat id. */
    bodies: z.record(z.string(), z.string()).default({}),
    /** An aftermath: the match it follows, its game's name, and each seat's record of it, by seat id (TH-KIND-2). */
    match: z
      .object({ episodeId: z.string().min(1), game: z.string().min(1), records: z.record(z.string(), z.string()) })
      .strict()
      .optional(),
  })
  .strict();

export interface TownHallConfig {
  readonly kind: TownHallKind;
  readonly hostName: string;
  readonly place: string;
  readonly opening?: string;
  readonly floor: FloorMode;
  readonly then?: "moderated";
  readonly order?: readonly string[];
  readonly listening: readonly string[];
  readonly words: { readonly asked: number; readonly cut: number };
  /** Turns of speech in all before it closes (TH-BUDGET-1). Absent: one per seat, two when in turn goes on to moderated. */
  readonly budget?: number;
  readonly bodies: Readonly<Record<string, string>>;
  readonly match?: { readonly episodeId: string; readonly game: string; readonly records: Readonly<Record<string, string>> };
}

/**
 * Validates and completes a town hall config. The seats aren't known here, so the order, the bodies and the
 * records are checked against them at setup. Whether a host exists is the composition root's check.
 */
export function parseConfig(input: unknown): TownHallConfig {
  const c = configSchema.parse(input ?? {});
  if (c.kind === "aftermath" && !c.match) throw new Error("an aftermath needs its match: episodeId, game and each seat's record");
  if (c.kind === "gathering" && c.match) throw new Error("a gathering is linked to no match");
  const floor = c.floor ?? (c.kind === "aftermath" ? "in-turn" : "moderated");
  if (c.then && floor !== "in-turn") throw new Error("`then` only follows the in-turn floor");
  const w = c.words ?? WORDS_BY_KIND[c.kind];
  if (w.cut < w.asked) throw new Error(`words.cut (${w.cut}) is below words.asked (${w.asked})`);
  return {
    kind: c.kind,
    hostName: c.hostName,
    place: c.place,
    ...(c.opening ? { opening: c.opening } : {}),
    floor,
    ...(c.then ? { then: c.then } : {}),
    ...(c.order ? { order: c.order } : {}),
    listening: c.listening,
    words: w,
    // Absent: the default from budgetFor (rules.ts), counted at setup and stated in the prompts (ADR 9).
    ...(c.budget ? { budget: c.budget } : {}),
    bodies: c.bodies,
    ...(c.match ? { match: c.match } : {}),
  };
}
