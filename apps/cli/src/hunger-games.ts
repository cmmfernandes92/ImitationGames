/**
 * Composition root for Hunger Games matches from the CLI (ADR 2).
 *
 *   npm run hunger-games -- --seed 42                 one scripted match: stored, txt log written
 *   npm run hunger-games -- --count 200               many scripted matches in memory, summarised
 *   npm run hunger-games -- --players <model>[:<effort>],…
 *                                                     2–6 tributes, each played by the model given and named after it (a model
 *                                                     may play several tributes: "Claude Haiku 1", "Claude Haiku 2"), e.g.
 *                                                     --players claude-opus-5-5,claude-haiku-5-5,gpt-6.1-terra. Real API calls:
 *                                                     keys in .env; stops at --budget dollars (default 3), or never with --budget none.
 *   --config <file.json>                              any match: a partial config laid over the defaults
 *   --quiet                                           print only the summary
 *   --canon                                           model matches: the match counts for memory from the start (ADR 11); refused
 *                                                     unless every contestant has recorded consent and one seat, and no --minds
 *   --aftermath                                       any stored match (not --memory): its aftermath follows, everyone once in turn (ADR 28)
 *   --notebook-db <file>                              model matches: the Memory DB to load each contestant's mind from (default data/memory.db)
 *   --minds <dir>                                     model matches, playtests only: load <dir>/<seat id>.md as that tribute's mind instead
 */
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import type { EventStore as AftermathStore } from "@ig/core/ports";
import { runAftermath } from "./town-hall-run.ts";
import { createAIAgent, matchLog, matchLogLine, runEpisode, seatNames, type SeatNames } from "@ig/core/application";
import type { Ending, EventEnvelope, ModelEffort, Seat, SeatId } from "@ig/core/domain";
import type { Agent, Clock, EventStore } from "@ig/core/ports";
import { writeMatchLog } from "@ig/adapters/match-log-file";
import { createMemoryEventStore } from "@ig/adapters/memory-event-store";
import { createSqliteEventStore } from "@ig/adapters/sqlite-event-store";
import { createSqliteTelemetry } from "@ig/adapters/sqlite-telemetry";
import { hungerGames, parseConfig, type HungerGamesConfig, type HungerGamesOutcome } from "@ig/hunger-games";
import { hungerGamesDescriber } from "@ig/hunger-games/presentation";
import { hungerGamesPromptKit } from "@ig/hunger-games/prompt";
import { SCRIPTED_TRIBUTES, scriptedAgents } from "@ig/hunger-games/scripted";
import { hungerGamesCastNote } from "./cast-note.ts";
import { MAX_OUTPUT_TOKENS, budgetLabel, createProviders, loadEnv, parseBudget, spendCap, spendReport } from "./model-run.ts";
import { SEAT_MODELS, modelSpec, numberedAliases, seatIdOf } from "./seat-models.ts";
import { assertCanon, DEFAULT_NOTEBOOK_DB, loadMinds } from "./memory-setup.ts";

const { values } = parseArgs({
  options: {
    seed: { type: "string" },
    count: { type: "string" },
    players: { type: "string" },
    budget: { type: "string", default: "3" },
    config: { type: "string" },
    db: { type: "string", default: "data/match.db" },
    logs: { type: "string", default: "data/logs" },
    memory: { type: "boolean", default: false },
    quiet: { type: "boolean", default: false },
    canon: { type: "boolean", default: false },
    aftermath: { type: "boolean", default: false },
    minds: { type: "string" },
    "notebook-db": { type: "string", default: DEFAULT_NOTEBOOK_DB },
  },
});

const clock: Clock = { now: () => new Date().toISOString() };

/** --aftermath: the match just played gets its aftermath, everyone once in turn (ADR 28). Then the store closes. */
async function afterMatch(matchId: string, sqlite: (AftermathStore & { close(): void }) | undefined, budgetUsd: number): Promise<void> {
  try {
    // The aftermath loads the same minds as the match: from the Memory DB, or the same --minds files.
    if (values.aftermath && sqlite) await runAftermath(matchId, { store: sqlite, db: values.db, notebookDb: values["notebook-db"], mindsDir: values.minds, logs: values.logs, budgetUsd, quiet: values.quiet, clock });
  } finally {
    sqlite?.close();
  }
}
if (values.aftermath && values.memory) throw new Error("--aftermath needs the stored match: drop --memory");
const seed = values.seed ?? randomBytes(4).toString("hex");
const configInput: unknown = values.config ? JSON.parse(readFileSync(values.config, "utf8")) : {};
const config: HungerGamesConfig = parseConfig(configInput);
/** The runner's round limit sits past the day cap, so the module's own cap (a rules bug) is what ends a runaway match. */
const safetyLimit = config.maxDays + 1;
const describe = hungerGamesDescriber(config);

const MAX_TRIBUTES = 6;
/**
 * The effort each model plays the Hunger Games at unless the seat names one: the playtest's settings, so matches play
 * as they did there. Haiku thinks hard; other Claude models and the slow thinkers play at low effort.
 */
const HUNGER_GAMES_EFFORT: Readonly<Record<string, ModelEffort>> = {
  "claude-haiku-5-5": "high",
  "claude-sonnet-5-5": "low",
  "claude-opus-5-5": "low",
  "claude-fable-5-2": "low",
  "deepseek-flash": "low",
};

function summarise(ending: Ending): string {
  if (ending.kind !== "outcome") return `${ending.kind}: ${ending.reason}`;
  return (ending.outcome as HungerGamesOutcome).reason;
}

async function single(): Promise<void> {
  const sqlite = values.memory ? undefined : createSqliteEventStore(values.db);
  const store: EventStore = sqlite ?? createMemoryEventStore();
  const episodeId = `hunger-games-${seed}-${Date.now().toString(36)}`;
  const started = performance.now();
  const result = await runEpisode({ module: hungerGames, episodeId, seed, config, seats: SCRIPTED_TRIBUTES, agents: scriptedAgents(SCRIPTED_TRIBUTES, seed, config), store, clock, safetyLimit });
  const ms = performance.now() - started;
  const logPath = writeMatchLog(values.logs, result.events, describe);
  if (!values.quiet) console.log(matchLog(result.events, describe).join("\n"));
  console.log(`\n${episodeId}: ${summarise(result.ending)} · day ${result.state.day} · ${result.events.length} events in ${ms.toFixed(0)} ms\ntxt log: ${logPath}${sqlite ? `\nmatch db: ${values.db}` : ""}`);
  await afterMatch(episodeId, sqlite, Number.POSITIVE_INFINITY);
  if (result.ending.kind === "aborted") process.exitCode = 1;
}

async function batch(count: number): Promise<void> {
  if (!Number.isInteger(count) || count < 1) throw new Error("--count needs a positive integer");
  const endings: Record<string, number> = {};
  const days: number[] = [];
  const started = performance.now();
  for (let i = 0; i < count; i++) {
    const matchSeed = `${seed}-${i}`;
    const result = await runEpisode({
      module: hungerGames,
      episodeId: `batch-${matchSeed}`,
      seed: matchSeed,
      config,
      seats: SCRIPTED_TRIBUTES,
      agents: scriptedAgents(SCRIPTED_TRIBUTES, matchSeed, config),
      store: createMemoryEventStore(),
      clock,
      safetyLimit,
    });
    const kind = result.ending.kind === "outcome" ? (result.ending.outcome as HungerGamesOutcome).ending : result.ending.kind;
    endings[kind] = (endings[kind] ?? 0) + 1;
    days.push(result.state.day);
  }
  days.sort((a, b) => a - b);
  const mean = days.reduce((a, b) => a + b, 0) / count;
  console.log(
    `${count} scripted matches in ${((performance.now() - started) / 1000).toFixed(1)} s (seed ${seed}-0…${count - 1})\n` +
      `endings ${JSON.stringify(endings)}\nlength: mean ${mean.toFixed(1)} days, median ${days[Math.floor(count / 2)]}, max ${days.at(-1)}`,
  );
  if (endings["aborted"]) process.exitCode = 1;
}

/** --players m[:effort],…: one tribute per entry, named by its model's alias, numbered when a model plays several. */
function playerSeats(list: string): Seat[] {
  const entries = list.split(",").map((e) => e.trim()).filter(Boolean);
  if (entries.length < 2 || entries.length > MAX_TRIBUTES) throw new Error(`--players: a match has 2–${MAX_TRIBUTES} tributes; ${entries.length} given`);
  const specs = entries.map((entry) => modelSpec(entry, `--players ${entry}`));
  const names = numberedAliases(specs.map((s) => s.seatModel));
  return specs.map(({ model, seatModel: m, effort }, i): Seat => {
    const chosen = effort ?? HUNGER_GAMES_EFFORT[model] ?? m.effort;
    const name = names[i] as string;
    return { seatId: seatIdOf(name), contestantId: m.contestantId, displayName: name, agentKind: "ai", binding: { provider: m.provider, model, ...(chosen ? { effort: chosen } : {}) } };
  });
}

async function modelMatch(list: string): Promise<void> {
  const budgetUsd = parseBudget(values.budget);
  if (values.canon && values.memory) throw new Error("--canon needs a stored match: drop --memory");
  // Each AI seat loads its contestant's mind, and records the notebook revision it played with (ADR 17).
  const loaded = loadMinds(playerSeats(list), { notebookDb: values["notebook-db"], mindsDir: values.minds });
  const seats = loaded.seats;
  const setup = loaded.override ? { mindsOverride: true } : {};
  if (values.canon) assertCanon({ moduleId: hungerGames.id, rulesetVersion: hungerGames.rulesetVersion, seats, setup, databases: [values.db, values["notebook-db"]] });
  loadEnv();
  const providers = createProviders(seats.flatMap((s) => (s.binding ? [s.binding.provider] : [])));

  const sqlite = values.memory ? undefined : createSqliteEventStore(values.db);
  const store: EventStore = sqlite ?? createMemoryEventStore();
  const telemetryDb = createSqliteTelemetry(values.memory ? ":memory:" : values.db);
  const episodeId = `hunger-games-${seed}-${Date.now().toString(36)}`;
  const controller = new AbortController();
  const { telemetry, spend } = spendCap({ budgetUsd, sink: telemetryDb, controller, warn: console.log });

  const kit = hungerGamesPromptKit(config);
  const castNote = hungerGamesCastNote(seats);
  const agents: Record<SeatId, Agent> = Object.fromEntries(
    seats.map((seat) => {
      const binding = seat.binding;
      const provider = binding ? providers[binding.provider] : undefined;
      if (!binding || !provider) throw new Error(`no provider for ${seat.displayName}`);
      return [
        seat.seatId,
        createAIAgent({
          episodeId,
          seat,
          provider,
          identity: { contestantName: SEAT_MODELS[binding.model]?.name ?? binding.model, castNote },
          kit,
          ...(loaded.minds[seat.seatId] !== undefined ? { mind: loaded.minds[seat.seatId] } : {}),
          maxOutputTokens: MAX_OUTPUT_TOKENS,
          telemetry,
          onFatal: (error) => controller.abort(error),
        }),
      ];
    }),
  );

  let names: SeatNames | undefined;
  const onEvent = (envelope: EventEnvelope) => {
    names ??= seatNames([envelope]);
    if (values.quiet) return;
    const line = matchLogLine(envelope, describe, names);
    if (line !== undefined) console.log(line);
  };

  const who = seats.map((s) => `${s.displayName} (${SEAT_MODELS[s.binding?.model ?? ""]?.name ?? "?"}${s.binding?.effort ? `, effort ${s.binding.effort}` : ""})`).join(", ");
  const mindCount = Object.keys(loaded.minds).length;
  const memory = `${mindCount ? `minds for ${mindCount} tributes${loaded.override ? " (from files)" : ""}` : loaded.noNotebookDb ? `no minds (no Memory DB at ${loaded.noNotebookDb})` : "no minds"}${values.canon ? ", canon" : ""}`;
  console.log(`${episodeId}: ${who}, ${memory}, seed ${seed}, ${budgetLabel(budgetUsd)}\n`);
  const started = performance.now();
  const result = await runEpisode({
    module: hungerGames,
    episodeId,
    seed,
    config,
    seats,
    agents,
    store,
    clock,
    telemetry,
    ...(values.canon ? { canon: true } : {}),
    ...(Object.keys(setup).length ? { setup } : {}),
    signal: controller.signal,
    onEvent,
    safetyLimit,
  });
  const seconds = (performance.now() - started) / 1000;
  const logPath = writeMatchLog(values.logs, result.events, describe);
  const totals = telemetryDb.totals(episodeId);
  telemetryDb.close();
  console.log(
    `\n${episodeId}: ${summarise(result.ending)} · day ${result.state.day} · ${result.events.length} events in ${seconds.toFixed(0)} s` +
      spendReport(spend, totals, { logPath, ...(sqlite ? { db: values.db } : {}) }),
  );
  await afterMatch(episodeId, sqlite, budgetUsd);
  if (result.ending.kind === "aborted") process.exitCode = 1;
}

if (values.count && values.players !== undefined) throw new Error("use --count (scripted) or --players (real models), not both");
if (values.count) await batch(Number(values.count));
else if (values.players !== undefined) await modelMatch(values.players);
else await single();
