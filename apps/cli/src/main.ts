/**
 * Composition root for the CLI (ADR 2): the only place, with the server's, that knows
 * concrete adapters.
 *
 *   npm run match -- --seed 42            play one scripted match, store it, write its txt log
 *   npm run match -- --count 1000         play many scripted matches in memory and summarise them
 *   npm run match -- --cast haiku         play one match with Claude Haiku in every seat (real API calls;
 *                                         needs ANTHROPIC_API_KEY in .env; stops at --budget dollars,
 *                                         or never with --budget none; --effort low…max sets thinking effort)
 *   --jester                              any match: put a jester in the mix (2 wolves, seer, doctor, jester, 3 villagers)
 *   --rounds <n>                          any match: bidding rounds per day discussion, so n speeches a day (default 3)
 *   --notes <dir>                         Haiku matches: load <dir>/<seat id>.md into that player's prompt as its pinned notes
 *   --human <seat id>                     Haiku matches: you play that seat in the terminal and see only what it sees
 *   --guide <seat id>                     Haiku matches: that seat stays Claude Haiku, but you give it a direction at the
 *                                         start of each night and day, and see only what it sees (one of --human/--guide)
 *   --role <seat id>=<role>               any match, repeatable: fix that seat's role, e.g. --role haiku-3=jester
 *                                         (a jester turns on --jester). Players are told some roles were fixed, not which.
 *   --players <model>[:<effort>],…        a match of 8 different models, each seat named by its model's alias (GPT Sol,
 *                                         Claude Opus, Gemini Carbon…), e.g. --players claude-opus-5-5,gpt-6.2-sol,… The
 *                                         players know who is who. --human/--guide/--role take the seat ids (gptsol…).
 *   --seat <seat id>=<model id>[:<effort>] Haiku matches, repeatable: another model plays that seat instead, e.g.
 *                                         --seat haiku-3=gemini-4-carbon, haiku-5=gpt-6.1-terra or haiku-7=deepseek-v4-pro
 *                                         (needs GEMINI_API_KEY, OPENAI_API_KEY or DEEPSEEK_API_KEY in .env). The seat keeps
 *                                         its name; players are told which models are at the table, not which seat.
 */
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { createAIAgent, isVisibleTo, matchLog, matchLogLine, runEpisode, seatNames, type SeatNames } from "@ig/core/application";
import type { EventEnvelope, ModelBinding, ModelEffort, Seat, SeatId, SeatView } from "@ig/core/domain";
import type { Agent, Clock, EventStore, ModelCallTelemetry, ModelProvider, RequestTelemetry, Telemetry } from "@ig/core/ports";
import { createAnthropicProvider } from "@ig/adapters/anthropic-provider";
import { createGeminiProvider } from "@ig/adapters/gemini-provider";
import { createOpenAIProvider } from "@ig/adapters/openai-provider";
import { createDeepSeekProvider } from "@ig/adapters/deepseek-provider";
import { writeMatchLog } from "@ig/adapters/match-log-file";
import { createMemoryEventStore } from "@ig/adapters/memory-event-store";
import { createSqliteEventStore } from "@ig/adapters/sqlite-event-store";
import { createSqliteTelemetry } from "@ig/adapters/sqlite-telemetry";
import { parseConfig, ROLE_IDS, werewolf, type WerewolfOutcome } from "@ig/werewolf";
import { describeWerewolfEvent } from "@ig/werewolf/presentation";
import { werewolfPromptKit } from "@ig/werewolf/prompt";
import { FAMOUS_WOLVES, scriptedAgents } from "@ig/werewolf/scripted";
import { createTerminalHumanAgent } from "./human.ts";
import { createTerminalInput } from "./terminal-input.ts";

const { values } = parseArgs({
  options: {
    seed: { type: "string" },
    count: { type: "string" },
    cast: { type: "string", default: "scripted" },
    budget: { type: "string", default: "3" },
    effort: { type: "string" },
    db: { type: "string", default: "data/match.db" },
    logs: { type: "string", default: "data/logs" },
    memory: { type: "boolean", default: false },
    quiet: { type: "boolean", default: false },
    jester: { type: "boolean", default: false },
    notes: { type: "string" },
    human: { type: "string" },
    guide: { type: "string" },
    role: { type: "string", multiple: true },
    seat: { type: "string", multiple: true },
    players: { type: "string" },
    rounds: { type: "string" },
  },
});

const clock: Clock = { now: () => new Date().toISOString() };
const seed = values.seed ?? randomBytes(4).toString("hex");
/** Seat pins from --role seat=role (ADR 22). */
const seatPins: Record<string, string> = Object.fromEntries(
  (values.role ?? []).map((pair) => {
    const [seatId, role] = pair.split("=");
    if (!seatId || !role) throw new Error(`--role ${pair}: use <seat id>=<role>, e.g. haiku-3=jester`);
    if (!(ROLE_IDS as readonly string[]).includes(role)) throw new Error(`--role ${pair}: roles are ${ROLE_IDS.join(", ")}`);
    return [seatId, role];
  }),
);
/** A pinned jester needs a jester in the mix. */
const withJester = values.jester || Object.values(seatPins).includes("jester");
/** --rounds N: bidding rounds in each day discussion, so N speeches a day (the game's default is 3). */
const rounds = values.rounds === undefined ? undefined : Number(values.rounds);
if (rounds !== undefined && (!Number.isInteger(rounds) || rounds < 1)) throw new Error("--rounds needs a whole number of 1 or more");
const configInput = {
  // The jester replaces a villager (docs/games/werewolf/design.md); without it the module's default mix applies.
  ...(withJester ? { roleMix: { wolf: 2, seer: 1, doctor: 1, jester: 1, villager: 3 } } : {}),
  ...(rounds !== undefined ? { caps: { discussionRounds: rounds } } : {}),
  ...(Object.keys(seatPins).length ? { seatPins } : {}),
};


async function single(seed: string): Promise<void> {
  const sqlite = values.memory ? undefined : createSqliteEventStore(values.db);
  const store: EventStore = sqlite ?? createMemoryEventStore();
  const episodeId = `werewolf-${seed}-${Date.now().toString(36)}`;
  const started = performance.now();
  const result = await runEpisode({
    module: werewolf,
    episodeId,
    seed,
    config: configInput,
    seats: FAMOUS_WOLVES,
    agents: scriptedAgents(FAMOUS_WOLVES, seed),
    store,
    clock,
  });
  const ms = performance.now() - started;
  const logPath = writeMatchLog(values.logs, result.events, describeWerewolfEvent);
  sqlite?.close();

  if (!values.quiet) console.log(matchLog(result.events, describeWerewolfEvent).join("\n"));
  console.log(
    `\n${episodeId}: ${summarise(result.ending)} · ${result.events.length} events in ${ms.toFixed(0)} ms` +
      `\ntxt log: ${logPath}${sqlite ? `\nmatch db: ${values.db}` : ""}`,
  );
  if (result.ending.kind === "aborted") process.exitCode = 1;
}

const EFFORTS: readonly ModelEffort[] = ["low", "medium", "high", "xhigh", "max"];

/** Claude Haiku 5.5 in all eight seats, at the model's default effort unless one is given. */
function haikuSeats(effort: ModelEffort | undefined): readonly Seat[] {
  const binding: ModelBinding = { provider: "anthropic", model: "claude-haiku-5-5", ...(effort ? { effort } : {}) };
  return Array.from({ length: 8 }, (_, i) => ({
    seatId: `haiku-${i + 1}`,
    contestantId: "haiku",
    displayName: `Haiku ${i + 1}`,
    agentKind: "ai",
    binding,
  }));
}
/**
 * Models a seat can be given: the name each one is told it is, the alias its seat carries in a
 * --players match (no numbers, no dashes), its provider, contestant and maker.
 */
interface SeatModel {
  readonly name: string;
  readonly alias: string;
  readonly provider: "anthropic" | "gemini" | "openai" | "deepseek";
  readonly contestantId: string;
  readonly maker: string;
  /**
   * The effort this model plays at unless its seat says otherwise (ADR 25). Set for heavy thinkers: their
   * thinking is never shown (ADR 23), and at their default DeepSeek V4 Pro can think for minutes
   * or run out of room (docs/models.md).
   */
  readonly effort?: ModelEffort;
}
const claude = (name: string, alias: string, contestantId: string, effort?: ModelEffort): SeatModel => ({ name, alias, provider: "anthropic", contestantId, maker: "Anthropic", ...(effort ? { effort } : {}) });
const google = (name: string, alias: string, effort?: ModelEffort): SeatModel => ({ name, alias, provider: "gemini", contestantId: "gemini", maker: "Google", ...(effort ? { effort } : {}) });
const openai = (name: string, alias: string, effort?: ModelEffort): SeatModel => ({ name, alias, provider: "openai", contestantId: "chatgpt", maker: "OpenAI", ...(effort ? { effort } : {}) });
const deepseek = (name: string, alias: string, effort?: ModelEffort): SeatModel => ({ name, alias, provider: "deepseek", contestantId: "deepseek", maker: "DeepSeek", ...(effort ? { effort } : {}) });
const SEAT_MODELS: Readonly<Record<string, SeatModel>> = {
  "claude-fable-5-2": claude("Claude Fable 5.2", "Claude Fable", "fable", "low"),
  "claude-opus-5-5": claude("Claude Opus 5.5", "Claude Opus", "opus"),
  "claude-sonnet-5-5": claude("Claude Sonnet 5.5", "Claude Sonnet", "sonnet"),
  "claude-haiku-5-5": claude("Claude Haiku 5.5", "Claude Haiku", "haiku"),
  "gemini-4-carbon": google("Gemini 4 Carbon", "Gemini Carbon", "low"),
  "gemini-4-argon": google("Gemini 4 Argon", "Gemini Argon", "low"),
  "gemini-4-neon": google("Gemini 4 Neon", "Gemini Neon", "low"),
  "gemini-4-hydrogen": google("Gemini 4 Hydrogen", "Gemini Hydrogen", "low"),
  "gemini-3.8-flash": google("Gemini 3.8 Flash", "Gemini Flash"),
  "gemini-3.5-flash-lite": google("Gemini 3.5 Flash-Lite", "Gemini Flash Lite"),
  "gpt-6.2-astra": openai("GPT-6.2 Astra", "GPT Astra", "low"),
  "gpt-6.2-sol": openai("GPT-6.2 Sol", "GPT Sol"),
  "gpt-6.1-terra": openai("GPT-6.1 Terra", "GPT Terra"),
  "gpt-6-luna": openai("GPT-6 Luna", "GPT Luna"),
  "deepseek-v4-pro": deepseek("DeepSeek V4 Pro", "DeepSeek Pro", "low"),
  "deepseek-flash": deepseek("DeepSeek Flash", "DeepSeek Flash"),
};

/** A seat id from an alias: lower case, no spaces, no dashes ("GPT Sol" → "gptsol"). */
const seatIdOf = (alias: string) => alias.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * --players m1,m2,…: one seat per model, all different, each seat named by its model's alias
 * ("GPT Sol", "Claude Opus"). A model may carry its own effort: deepseek-v4-pro:high. The players
 * know who is who: every name is the model playing it.
 */
function playerSeats(list: string, matchEffort: ModelEffort | undefined): Seat[] {
  const entries = list.split(",").map((e) => e.trim()).filter(Boolean);
  const seats = entries.map((entry): Seat => {
    const [model, effort] = entry.split(":");
    const m = model ? SEAT_MODELS[model] : undefined;
    if (!model || !m) throw new Error(`--players ${entry}: models are ${Object.keys(SEAT_MODELS).join(", ")}`);
    if (effort !== undefined && !EFFORTS.includes(effort as ModelEffort)) throw new Error(`--players ${entry}: effort must be one of ${EFFORTS.join(", ")}`);
    const chosen = (effort as ModelEffort | undefined) ?? m.effort ?? matchEffort;
    return { seatId: seatIdOf(m.alias), contestantId: m.contestantId, displayName: m.alias, agentKind: "ai", binding: { provider: m.provider, model, ...(chosen ? { effort: chosen } : {}) } };
  });
  const ids = seats.map((s) => s.seatId);
  const twice = ids.find((id, i) => ids.indexOf(id) !== i);
  if (twice) throw new Error(`--players: ${seats.find((s) => s.seatId === twice)!.displayName} is listed twice; every player is a different model`);
  if (seats.length !== 8) throw new Error(`--players: Werewolf seats 8 players; ${seats.length} given`);
  return seats;
}

/** Who is at the table, for a --players match: every name is its model (ADR 22's disclosure). */
function namedCastNote(seats: readonly Seat[], humanSeat: string | undefined, guidedSeat: string | undefined): string {
  const ai = seats.flatMap((s) => {
    const m = s.binding ? SEAT_MODELS[s.binding.model] : undefined;
    return m ? [`${m.alias} is ${m.name} (by ${m.maker})`] : [];
  });
  const human = humanSeat ? " One of these names is played by a human instead of its model." : "";
  const guided = guidedSeat ? " One of the players is guided by a human director, who gives it a direction at the start of each night and each day." : "";
  return `In this match every player is a different AI model, playing as itself, and each player's name is its model: ${listed(ai)}.${human}${guided} Each player has their own secret role and sees only their own game log.`;
}

/**
 * --seat <seat id>=<model id>[:<effort>]: those seats are played by another model instead of Haiku.
 * Effort: the seat's own if given, else the model's default, else --effort.
 */
function seatModels(pairs: readonly string[] | undefined): Record<SeatId, { model: string; effort?: ModelEffort }> {
  return Object.fromEntries(
    (pairs ?? []).map((pair) => {
      const [seatId, spec] = pair.split("=");
      const [model, effort] = (spec ?? "").split(":");
      if (!seatId || !model) throw new Error(`--seat ${pair}: use <seat id>=<model id>[:<effort>], e.g. haiku-3=gemini-4-carbon or haiku-3=deepseek-v4-pro:high`);
      if (!SEAT_MODELS[model]) throw new Error(`--seat ${pair}: models are ${Object.keys(SEAT_MODELS).join(", ")}`);
      if (effort !== undefined && !EFFORTS.includes(effort as ModelEffort)) throw new Error(`--seat ${pair}: effort must be one of ${EFFORTS.join(", ")}`);
      return [seatId, { model, ...(effort ? { effort: effort as ModelEffort } : {}) }];
    }),
  );
}

/** A Haiku seat recast for another model, with its effort: the seat's own, else the model's default, else --effort. */
function seatFor(seat: Seat, chosen: { model: string; effort?: ModelEffort }, matchEffort: ModelEffort | undefined): Seat {
  const m = SEAT_MODELS[chosen.model]!;
  const effort = chosen.effort ?? m.effort ?? matchEffort;
  return { ...seat, contestantId: m.contestantId, binding: { provider: m.provider, model: chosen.model, ...(effort ? { effort } : {}) } };
}

/** "a, b and c" */
const listed = (items: readonly string[]) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);
const counted = (n: number) => ["no", "one", "two", "three", "four", "five", "six", "seven", "eight"][n] ?? String(n);

/** Who is at the table, for a match with --seat: every model is named, no seat is (ADR 22). */
function mixedCastNote(seats: readonly Seat[], guidedSeat: string | undefined): string {
  const humans = seats.filter((s) => s.agentKind === "human").length;
  const haikus = seats.filter((s) => s.binding?.model === "claude-haiku-5-5").length;
  const others = seats.flatMap((s) => {
    const model = s.binding && s.binding.model !== "claude-haiku-5-5" ? SEAT_MODELS[s.binding.model] : undefined;
    return model ? [model] : [];
  });
  const parts = [
    ...(humans ? [`${counted(humans)} ${humans === 1 ? "player is a human" : "players are humans"}`] : []),
    ...(haikus ? [`${counted(haikus)} ${haikus === 1 ? "player is" : "players are separate instances of"} Claude Haiku`] : []),
    ...others.map((m) => `one player is ${m.name} (by ${m.maker})`),
  ];
  const guided = guidedSeat ? " One of the AI players is guided by a human director, who gives it a direction at the start of each night and each day." : "";
  return `In this match ${listed(parts)}.${guided} Each player has their own secret role and sees only their own game log.`;
}

/** Room for adaptive thinking plus the answer; under the SDK's non-streaming limit. */
const MAX_OUTPUT_TOKENS = 16_000;

async function haikuMatch(seed: string, budget: string, effortFlag: string | undefined): Promise<void> {
  // "none" turns the spend cap off; the cost is still recorded and printed.
  const budgetUsd = budget === "none" ? Number.POSITIVE_INFINITY : Number(budget);
  if (Number.isNaN(budgetUsd) || budgetUsd <= 0) throw new Error("--budget needs a positive number of dollars, or none");
  if (effortFlag !== undefined && !EFFORTS.includes(effortFlag as ModelEffort)) {
    throw new Error(`--effort must be one of ${EFFORTS.join(", ")}`);
  }
  const effort = effortFlag as ModelEffort | undefined;
  const humanSeat = values.human;
  const guidedSeat = values.guide;
  if (humanSeat && guidedSeat) throw new Error("use --human or --guide, not both: one person seeing two seats' views would be unfair");
  // The human plays as the human contestant; the seat keeps its name, so the name doesn't give them away.
  const named = values.players !== undefined;
  if (named && values.seat?.length) throw new Error("use --players or --seat, not both");
  const models = seatModels(values.seat);
  if (humanSeat && models[humanSeat]) throw new Error(`--seat ${humanSeat}: that seat is yours (--human)`);
  const base = named ? playerSeats(values.players!, effort) : haikuSeats(effort).map((s): Seat => (models[s.seatId] ? seatFor(s, models[s.seatId]!, effort) : s));
  const HAIKU_SEATS = base.map((s): Seat => (s.seatId === humanSeat ? { seatId: s.seatId, contestantId: "human", displayName: s.displayName, agentKind: "human" } : s));
  const seatList = HAIKU_SEATS.map((s) => s.seatId).join(", ");
  for (const [flag, seat] of [["--human", humanSeat], ["--guide", guidedSeat], ...Object.keys(models).map((m) => ["--seat", m] as const)] as const) {
    if (seat && !HAIKU_SEATS.some((s) => s.seatId === seat)) throw new Error(`${flag}: no seat ${seat} (${seatList})`);
  }
  const viewer = humanSeat ?? guidedSeat;
  try {
    process.loadEnvFile();
  } catch {
    // No .env in this folder: fall back to the environment.
  }
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("ANTHROPIC_API_KEY is not set (put it in .env at the repo root)");

  const sqlite = values.memory ? undefined : createSqliteEventStore(values.db);
  const store: EventStore = sqlite ?? createMemoryEventStore();
  const telemetryDb = createSqliteTelemetry(values.memory ? ":memory:" : values.db);
  const episodeId = `werewolf-${named ? "" : "haiku-"}${seed}-${Date.now().toString(36)}`;
  const controller = new AbortController();
  const config = parseConfig(configInput);
  const notes = readNotes(values.notes, HAIKU_SEATS);
  const provider = createAnthropicProvider({ apiKey });
  // Other providers, created only when a seat needs them.
  const needs = new Set(HAIKU_SEATS.flatMap((s) => (s.binding ? [s.binding.provider] : [])));
  const keyFor = (name: string) => {
    const key = process.env[name];
    if (!key) throw new Error(`${name} is not set (put it in .env at the repo root)`);
    return key;
  };
  const others: Record<string, ModelProvider> = {
    ...(needs.has("gemini") ? { gemini: createGeminiProvider({ apiKey: keyFor("GEMINI_API_KEY") }) } : {}),
    ...(needs.has("openai") ? { openai: createOpenAIProvider({ apiKey: keyFor("OPENAI_API_KEY") }) } : {}),
    ...(needs.has("deepseek") ? { deepseek: createDeepSeekProvider({ apiKey: keyFor("DEEPSEEK_API_KEY") }) } : {}),
  };

  // Spend cap: abort the episode once the recorded cost passes the budget.
  const spend = { costUsd: 0, calls: 0, failedCalls: 0, requests: 0, repaired: 0, fallbacks: 0 };
  const telemetry: Telemetry = {
    recordRequest(entry: RequestTelemetry) {
      spend.requests++;
      if (entry.attempts > 1 && !entry.fallback) spend.repaired++;
      if (entry.fallback) {
        spend.fallbacks++;
        // Shown live, so a broken run is visible in its first minute, not at the end. Not when a human
        // is at the terminal: the seat and the request kind would tell them another seat's role.
        if (!viewer) console.log(`  !! ${entry.seat} ${entry.kind}: fallback answer after ${entry.attempts} attempts`);
      }
      telemetryDb.recordRequest(entry);
    },
    recordModelCall(entry: ModelCallTelemetry) {
      spend.calls++;
      if (entry.error) {
        spend.failedCalls++;
        if (!viewer) console.log(`  !  ${entry.seat} (${entry.model}) ${entry.kind} attempt ${entry.attempt} failed: ${entry.error.slice(0, 160)}`);
      }
      if (Number.isFinite(entry.costUsd)) spend.costUsd += entry.costUsd;
      telemetryDb.recordModelCall(entry);
      if (spend.costUsd > budgetUsd && !controller.signal.aborted) {
        controller.abort(new Error(`spend cap reached: $${spend.costUsd.toFixed(4)} of $${budgetUsd}`));
      }
    },
  };

  const kit = werewolfPromptKit(config, HAIKU_SEATS.map((s) => s.seatId));
  // Every player is told who is at the table, but not which seat (ADR 22).
  const castNote = named
    ? // The seats before the human took one: the human's seat stays in the list under its model's name.
      namedCastNote(base, humanSeat, guidedSeat)
    : Object.keys(models).length
    ? mixedCastNote(HAIKU_SEATS, guidedSeat)
    : humanSeat
    ? "In this match one player is a human, and every other player is a separate instance of Claude Haiku. Each player has their own secret role and sees only their own game log."
    : guidedSeat
      ? "In this match every player is a separate instance of Claude Haiku. One of them is guided by a human director, who gives it a direction at the start of each night and each day. Each player has their own secret role and sees only their own game log."
      : "In this match every player is a separate instance of Claude Haiku. Each has their own secret role and sees only their own game log.";
  const terminal = viewer ? createTerminalInput() : undefined;
  // Closing the terminal (Ctrl-D) ends the match: nobody is left to answer for the seat.
  terminal?.onClose(() => {
    if (!controller.signal.aborted) controller.abort(new Error("the terminal closed"));
  });
  // The guided seat's direction for each night and day: asked for the first time it acts in that
  // night or day, so the match waits for it, then reused for the rest of that night or day.
  const directions = new Map<string, Promise<string | undefined>>();
  const directionFor = (view: SeatView): Promise<string | undefined> => {
    const started = [...view.events].reverse().find((e) => e.event.type === "phase_started")?.event as { round: number; phase: string } | undefined;
    if (!started || !terminal || !guidedSeat) return Promise.resolve(undefined);
    const when = started.phase === "night" ? "night" : "day";
    const key = `${started.round}:${when}`;
    let asked = directions.get(key);
    if (!asked) {
      const name = seatNames(view.events).name(guidedSeat);
      asked = terminal
        .question(`\n>>> Direction for ${name}, round ${started.round} ${when} (Enter to let it decide): `)
        .then((answer) => answer.trim() || undefined);
      directions.set(key, asked);
    }
    return asked;
  };
  const agents: Record<SeatId, Agent> = Object.fromEntries(
    HAIKU_SEATS.map((seat) => [
      seat.seatId,
      seat.seatId === humanSeat && terminal
        ? createTerminalHumanAgent({ input: terminal, print: (line) => console.log(line), kit })
        : createAIAgent({
            episodeId,
            seat,
            provider: (seat.binding && others[seat.binding.provider]) ?? provider,
            // An all-Haiku match keeps its old wording ("Claude Haiku"); every other seat is told its model's name.
            identity: { contestantName: (seat.binding && seat.binding.model !== "claude-haiku-5-5" ? SEAT_MODELS[seat.binding.model]?.name : undefined) ?? (named ? "Claude Haiku 5.5" : "Claude Haiku"), castNote },
            kit,
            ...(notes[seat.seatId] ? { pinnedNotes: notes[seat.seatId] } : {}),
            ...(seat.seatId === guidedSeat ? { direction: directionFor } : {}),
            maxOutputTokens: MAX_OUTPUT_TOKENS,
            telemetry,
            onFatal: (error) => controller.abort(error),
          }),
    ]),
  );

  let names: SeatNames | undefined;
  const onEvent = (envelope: EventEnvelope) => {
    if (!names) names = seatNames([envelope]);
    const event = envelope.event as { type: string };
    if (viewer) {
      // A human or a director sees exactly what their seat sees, in the words the AI players read.
      const line = isVisibleTo(envelope, { kind: "seat", seat: viewer }) ? kit.describe(envelope, viewer, names) : undefined;
      if (line !== undefined) console.log(line);
      if (["roles_revealed", "episode_ended"].includes(event.type)) console.log(matchLogLine(envelope, describeWerewolfEvent, names) ?? "");
      return;
    }
    if (values.quiet) return;
    const line = matchLogLine(envelope, describeWerewolfEvent, names);
    if (line !== undefined) console.log(line);
  };

  const cap = Number.isFinite(budgetUsd) ? `budget $${budgetUsd}` : "no spend cap";
  const pinsNote = Object.keys(seatPins).length ? `, fixed roles: ${Object.entries(seatPins).map(([s, r]) => `${s}=${r}`).join(" ")}` : "";
  const mix = `${withJester ? "with a jester" : "default mix"}${pinsNote}`;
  const memory = Object.keys(notes).length ? `pinned notes for ${Object.keys(notes).length} players` : "no pinned notes";
  const swapped = Object.entries(models).map(([seat, m]) => {
    const effort = m.effort ?? SEAT_MODELS[m.model]!.effort ?? effortFlag;
    return `${SEAT_MODELS[m.model]!.name} in ${seat}${effort ? ` (effort ${effort})` : ""}`;
  });
  const who = named
    ? HAIKU_SEATS.map((s) => `${s.displayName}${s.agentKind === "human" ? " (you)" : s.binding?.effort ? ` (effort ${s.binding.effort})` : ""}`).join(", ") + (guidedSeat ? `; ${guidedSeat} guided by you` : "")
    : swapped.length ? `${listed(swapped)}, Claude Haiku 5.5 in the other seats${humanSeat ? `, you in ${humanSeat}` : ""}${guidedSeat ? `, ${guidedSeat} guided by you` : ""}` : humanSeat ? `Claude Haiku 5.5 in 7 seats, you in ${humanSeat}` : guidedSeat ? `Claude Haiku 5.5 in all 8 seats, ${guidedSeat} guided by you` : "Claude Haiku 5.5 in all 8 seats";
  console.log(`${episodeId}: ${who}, ${mix}, effort ${effort ?? "default"}, ${memory}, seed ${seed}, ${cap}\n`);
  if (viewer) console.log(`You see exactly what ${viewer} sees. The full log is written to data/logs when the match ends.\n`);
  const started = performance.now();
  const result = await runEpisode({
    module: werewolf,
    episodeId,
    seed,
    config,
    seats: HAIKU_SEATS,
    agents,
    store,
    clock,
    telemetry,
    signal: controller.signal,
    onEvent,
  });
  const seconds = (performance.now() - started) / 1000;
  const logPath = writeMatchLog(values.logs, result.events, describeWerewolfEvent);
  const totals = telemetryDb.totals(episodeId);
  telemetryDb.close();
  sqlite?.close();
  terminal?.close();

  const promptTokens = totals.input + totals.cacheRead + totals.cacheWrite;
  const cachedShare = promptTokens > 0 ? (100 * totals.cacheRead) / promptTokens : 0;
  console.log(
    `\n${episodeId}: ${summarise(result.ending)} · ${result.events.length} events in ${seconds.toFixed(0)} s` +
      `\nrequests ${spend.requests} · model calls ${totals.calls} (${spend.failedCalls} failed) · repaired ${spend.repaired} · fallbacks ${spend.fallbacks}` +
      `\ntokens: input ${totals.input} · cache read ${totals.cacheRead} (${cachedShare.toFixed(0)}% of prompt tokens) · cache write ${totals.cacheWrite} · output ${totals.output}` +
      `\ncost $${totals.costUsd.toFixed(4)}` +
      `\ntxt log: ${logPath}${sqlite ? `\nmatch db: ${values.db} (events, requests, model_calls)` : ""}`,
  );
  if (result.ending.kind === "aborted") process.exitCode = 1;
}

async function batch(seed: string, count: number): Promise<void> {
  if (!Number.isInteger(count) || count < 1) throw new Error("--count needs a positive integer");
  const wins = { village: 0, wolves: 0, jester: 0 };
  let aborted = 0;
  let rounds = 0;
  const started = performance.now();
  for (let i = 0; i < count; i++) {
    const matchSeed = `${seed}-${i}`;
    const result = await runEpisode({
      module: werewolf,
      episodeId: `batch-${matchSeed}`,
      seed: matchSeed,
      config: configInput,
      seats: FAMOUS_WOLVES,
      agents: scriptedAgents(FAMOUS_WOLVES, matchSeed),
      store: createMemoryEventStore(),
      clock,
    });
    rounds += result.state.position?.round ?? 0;
    if (result.ending.kind === "outcome") wins[(result.ending.outcome as WerewolfOutcome).winningTeam]++;
    else aborted++;
  }
  const ms = performance.now() - started;
  const pct = (n: number) => `${((100 * n) / count).toFixed(1)}%`;
  console.log(
    `${count} scripted matches in ${(ms / 1000).toFixed(1)} s (seed ${seed}-0…${count - 1})\n` +
      `village ${wins.village} (${pct(wins.village)}) · wolves ${wins.wolves} (${pct(wins.wolves)})` +
      `${withJester ? ` · jester ${wins.jester} (${pct(wins.jester)})` : ""} · aborted ${aborted}\n` +
      `average length ${(rounds / count).toFixed(2)} rounds`,
  );
  if (aborted > 0) process.exitCode = 1;
}

function summarise(ending: { kind: string; outcome?: unknown; reason?: string }): string {
  if (ending.kind !== "outcome") return `${ending.kind}: ${ending.reason}`;
  const outcome = ending.outcome as WerewolfOutcome;
  return outcome.winningTeam === "jester" ? `the jester wins (${outcome.reason})` : `the ${outcome.winningTeam} win (${outcome.reason})`;
}

/** Pinned notes per seat from `<dir>/<seat id>.md`; seats without a file get none. */
function readNotes(dir: string | undefined, seats: readonly Seat[]): Record<SeatId, string> {
  if (!dir) return {};
  if (!existsSync(dir)) throw new Error(`--notes: no folder ${dir}`);
  const notes: Record<SeatId, string> = {};
  for (const seat of seats) {
    const file = join(dir, `${seat.seatId}.md`);
    if (existsSync(file)) notes[seat.seatId] = readFileSync(file, "utf8").trim();
  }
  return notes;
}

// Dispatch last: the constants above must be initialised before any command runs.
if (values.count) {
  await batch(seed, Number(values.count));
} else if (values.players !== undefined) {
  await haikuMatch(seed, values.budget, values.effort);
} else if (values.cast === "scripted") {
  await single(seed);
} else if (values.cast === "haiku") {
  await haikuMatch(seed, values.budget, values.effort);
} else {
  throw new Error(`unknown --cast ${values.cast} (scripted or haiku)`);
}
