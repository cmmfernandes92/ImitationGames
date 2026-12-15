/**
 * The temporary rewatch (ADR 24): one stored episode, read back from the event store and handed to
 * the feed exactly as a live one would be. A development aid until rewatch is designed (an episode
 * list, streaming a stored log); remove or replace it then.
 */
import { onlySeats, type EpisodeId, type EventEnvelope } from "@ig/core/domain";
import type { EventStore } from "@ig/core/ports";
import type { WerewolfEvent } from "@ig/werewolf";

/** Stored events of one episode, ready for the feed. Throws if the store has no such episode. */
export function rewatchEvents(store: EventStore, episodeId: EpisodeId): EventEnvelope[] {
  const events = store.readEvents(episodeId);
  if (events.length === 0) {
    const known = store.listEpisodes().map((e) => e.episodeId);
    throw new Error(`no stored episode "${episodeId}". Stored: ${known.join(", ") || "none"}`);
  }
  return withStandInJesterPlan(events);
}

/** Lines a stand-in jester may say. Presentation only: they are never stored (ADR 24). */
const STAND_IN_PLANS = [
  "They'll spend the day hunting a wolf. I only have to look like one: a claim nobody can check, a slip I won't correct, and they'll vote me out and call it justice.",
  "My plan is simple. Be a little too loud, a little too sure, and wrong at the right moment. Let them think exiling me was their idea.",
  "Everyone here wants to stay alive. I want the opposite. I'll push until someone pushes back, and then I'll make it very easy to vote for me.",
];

/**
 * Matches stored before the jester's first-night plan existed (WW1-JESTER-2) have no `jester_plan`. So the
 * screen still has its jester moment, one is put in for the rewatch, right where the phase would have
 * emitted it, with a stand-in line. The copy handed to the feed is renumbered; the store is untouched.
 */
export function withStandInJesterPlan(events: readonly EventEnvelope[]): EventEnvelope[] {
  const of = (e: EventEnvelope) => e.event as WerewolfEvent | { type: "phase_started"; round: number; phase: string };
  if (events.some((e) => of(e).type === "jester_plan")) return [...events];
  const jester = events.map(of).find((e) => e.type === "role_assigned" && e.role === "jester");
  const firstNight = events.findIndex((e) => {
    const event = of(e);
    return event.type === "phase_started" && event.round === 1 && event.phase === "night";
  });
  const night = events[firstNight];
  if (!jester || jester.type !== "role_assigned" || !night) return [...events];

  const pick = [...night.episodeId].reduce((sum, c) => sum + c.charCodeAt(0), 0) % STAND_IN_PLANS.length;
  const event: WerewolfEvent = { type: "jester_plan", seat: jester.seat, requestId: `${night.episodeId}:stand-in`, text: STAND_IN_PLANS[pick] as string };
  const plan: EventEnvelope = {
    id: `${night.episodeId}:stand-in-jester-plan`,
    episodeId: night.episodeId,
    seq: night.seq + 1,
    at: night.at,
    audience: onlySeats([jester.seat], { spectator: true }),
    event,
  };
  return [...events.slice(0, firstNight + 1), plan, ...events.slice(firstNight + 1).map((e) => ({ ...e, seq: e.seq + 1 }))];
}

/** Short on-screen names for models a seat can be swapped to with the CLI's --seat. */
const MODEL_NAMES: Readonly<Record<string, string>> = {
  "claude-fable-5-2": "Claude Fable",
  "claude-opus-5-5": "Claude Opus",
  "claude-sonnet-5-5": "Claude Sonnet",
  "gemini-4-carbon": "Gemini Carbon",
  "gemini-4-argon": "Gemini Argon",
  "gemini-4-neon": "Gemini Neon",
  "gemini-4-hydrogen": "Gemini Hydrogen",
  "gemini-3.8-flash": "Gemini Flash",
  "gemini-3.5-flash-lite": "Gemini Flash Lite",
  "gpt-6.3-astra": "GPT Astra",
  "gpt-6.2-astra": "GPT Astra",
  "gpt-6.2-sol": "GPT Sol",
  "gpt-6.1-terra": "GPT Terra",
  "gpt-6-luna": "GPT Luna",
  "deepseek-v4-pro": "DeepSeek Pro",
  "deepseek-flash": "DeepSeek Flash",
  "kimi-k3.1-pro": "Kimi Pro",
};

/** Fields that hold words people read; ids and other fields are never touched. */
const READ_FIELDS = new Set(["text", "reason", "displayName"]);

/**
 * Presentation only (`--real-names`): in a mixed match every seat keeps a neutral name like "Haiku 2"
 * so the players can't tell who is who (ADR 22). For watching, a seat played by another model takes
 * that model's name, in the cast list and in every line that names it ("Haiku 2" or "haiku-2").
 * Seat ids stay as they are. The store is untouched.
 */
export function withRealNames(events: readonly EventEnvelope[]): EventEnvelope[] {
  const started = events.find((e) => e.event.type === "episode_started")?.event as
    | { seats: readonly { seatId: string; displayName: string; binding?: { model: string } }[] }
    | undefined;
  const renames = (started?.seats ?? []).flatMap((s) => {
    const name = s.binding ? MODEL_NAMES[s.binding.model] : undefined;
    return name ? [{ from: [s.displayName, s.seatId], to: name }] : [];
  });
  if (renames.length === 0) return [...events];
  const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patterns = renames.map((r) => ({ re: new RegExp(`\\b(?:${r.from.map(escape).join("|")})\\b`, "gi"), to: r.to }));
  const rename = (text: string) => patterns.reduce((t, p) => t.replace(p.re, p.to), text);
  const walk = (value: unknown, key?: string): unknown => {
    if (typeof value === "string") return key && READ_FIELDS.has(key) ? rename(value) : value;
    if (Array.isArray(value)) return value.map((v) => walk(v, key));
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, walk(v, k)]));
    return value;
  };
  return events.map((e) => ({ ...e, event: walk(e.event) as EventEnvelope["event"] }));
}
