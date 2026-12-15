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
 *   --canon                               real-model matches: the match counts for memory from the start (ADR 11); refused unless
 *                                         every AI contestant has recorded consent, every person is known (and not a test person on real DBs),
 *                                         one seat each and no --minds
 *   --aftermath                           any stored match (not --memory): its aftermath follows, everyone once in turn (ADR 28)
 *   --notebook-db <file>                  real-model matches: the Memory DB to load each contestant's mind from (default data/memory.db)
 *   --minds <dir>                         real-model matches, playtests only: load <dir>/<seat id>.md as that player's mind instead
 *   --human <person id>                   real-model matches: that person plays as themselves (under their own name) from the terminal
 *                                         and sees only what their seat sees. Adds one seat in --players, or replaces one Haiku seat in --cast haiku.
 *   --guide <seat id>=<person id>         real-model matches: that AI seat keeps its model, name and mind, while that person gives it a
 *                                         direction at the start of each night and day, seeing only what it sees (one of --human/--guide)
 *   --role <seat id>=<role>               any match, repeatable: fix that seat's role, e.g. --role haiku-3=jester
 *                                         (a jester turns on --jester). Players are told some roles were fixed, not which.
 *   --players <model>[:<effort>],…        a match of named models, each seat named by its model's alias (GPT Sol,
 *                                         Claude Opus, Gemini Carbon…), e.g. --players claude-opus-5-5,gpt-6.2-sol,… The
 *                                         players know who is who. A model listed twice plays two seats, numbered
 *                                         ("Claude Haiku 1", "Claude Haiku 2"). 8 players by default (including --human); any other number needs
 *                                         --wolves. --guide and --role take the seat ids (gptsol…).
 *   --wolves <n>                          --players matches: how many wolves; the rest are a seer, a doctor, a jester if
 *                                         --jester, and villagers (for example 11 players: --wolves 3)
 *   --seat <seat id>=<model id>[:<effort>] Haiku matches, repeatable: another model plays that seat instead, e.g.
 *                                         --seat haiku-3=gemini-4-carbon, haiku-5=gpt-6.1-terra or haiku-7=deepseek-v4-pro
 *                                         (needs GEMINI_API_KEY, OPENAI_API_KEY, DEEPSEEK_API_KEY or KIMI_API_KEY in .env). The seat keeps
 *                                         its name; players are told which models are at the table, not which seat.
 */
import { randomBytes } from "node:crypto";
import { parseArgs } from "node:util";
import type { EventStore as AftermathStore } from "@ig/core/ports";
import { runAftermath } from "./town-hall-run.ts";
import { createAIAgent, matchLog, runEpisode, seatNames } from "@ig/core/application";
import type { ModelBinding, ModelEffort, Seat, SeatId, SeatView } from "@ig/core/domain";
import type { Agent, Clock, EventStore, ModelProvider } from "@ig/core/ports";
import { writeMatchLog } from "@ig/adapters/match-log-file";
import { createMemoryEventStore } from "@ig/adapters/memory-event-store";
import { createSqliteEventStore } from "@ig/adapters/sqlite-event-store";
import { createSqliteTelemetry } from "@ig/adapters/sqlite-telemetry";
import { parseConfig, ROLE_IDS, werewolf, type WerewolfOutcome } from "@ig/werewolf";
import { describeWerewolfEvent } from "@ig/werewolf/presentation";
import { werewolfPromptKit } from "@ig/werewolf/prompt";
import { FAMOUS_WOLVES, scriptedAgents } from "@ig/werewolf/scripted";
import { haikuCastNote, listed, mixedCastNote, namedCastNote } from "./cast-note.ts";
import { createTerminalHumanAgent } from "./human.ts";
import { MAX_OUTPUT_TOKENS, budgetLabel, createProviders, loadEnv, parseBudget, spendCap, spendReport } from "./model-run.ts";
import { EFFORTS, SEAT_MODELS, modelSpec, numberedAliases, seatIdOf } from "./seat-models.ts";
import { assertCanon, DEFAULT_NOTEBOOK_DB, loadMinds } from "./memory-setup.ts";
import { personFor, type Person } from "./people.ts";
import { createTerminalInput } from "./terminal-input.ts";
import { createTerminalView, formatStartLines } from "./terminal-view.ts";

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
    minds: { type: "string" },
    canon: { type: "boolean", default: false },
    aftermath: { type: "boolean", default: false },
    "notebook-db": { type: "string", default: DEFAULT_NOTEBOOK_DB },
    human: { type: "string" },
    guide: { type: "string" },
    role: { type: "string", multiple: true },
    seat: { type: "string", multiple: true },
    players: { type: "string" },
    rounds: { type: "string" },
    wolves: { type: "string" },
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

  if (!values.quiet) console.log(matchLog(result.events, describeWerewolfEvent).join("\n"));
  console.log(
    `\n${episodeId}: ${summarise(result.ending)} · ${result.events.length} events in ${ms.toFixed(0)} ms` +
      `\ntxt log: ${logPath}${sqlite ? `\nmatch db: ${values.db}` : ""}`,
  );
  await afterMatch(episodeId, sqlite, Number.POSITIVE_INFINITY);
  if (result.ending.kind === "aborted") process.exitCode = 1;
}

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
 * --players m1,m2,…: one seat per model, all different, each seat named by its model's alias
 * ("GPT Sol", "Claude Opus"). A model may carry its own effort: deepseek-v4-pro:high. The players
 * know who is who: every name is the model playing it.
 */
function playerSeats(list: string, matchEffort: ModelEffort | undefined): Seat[] {
  const entries = list.split(",").map((e) => e.trim()).filter(Boolean);
  const specs = entries.map((entry) => modelSpec(entry, `--players ${entry}`));
  // A model listed twice plays two seats, numbered, as in the Hunger Games ("Claude Haiku 1", "Claude Haiku 2").
  const names = numberedAliases(specs.map((s) => s.seatModel));
  const seats = specs.map(({ model, seatModel: m, effort }, i): Seat => {
    const chosen = effort ?? m.effort ?? matchEffort;
    const name = names[i] as string;
    return { seatId: seatIdOf(name), contestantId: m.contestantId, displayName: name, agentKind: "ai", binding: { provider: m.provider, model, ...(chosen ? { effort: chosen } : {}) } };
  });
  return seats;
}

/**
 * --wolves n: the role mix for a named cast of any size: n wolves, a seer, a doctor, a jester with --jester, and the
 * rest villagers. Absent: the module's default mix (or the jester mix), which seats 8.
 */
function roleMixFor(players: number): Record<string, unknown> {
  if (values.wolves === undefined) return {};
  const wolves = Number(values.wolves);
  const jester = withJester ? 1 : 0;
  const villagers = players - wolves - 2 - jester;
  if (!Number.isInteger(wolves) || wolves < 1) throw new Error("--wolves needs a whole number of 1 or more");
  if (villagers < 1) throw new Error(`--wolves ${wolves}: ${players} players leave no villagers after the wolves, seer, doctor${jester ? " and jester" : ""}`);
  return { roleMix: { wolf: wolves, seer: 1, doctor: 1, jester, villager: villagers } };
}

/**
 * --seat <seat id>=<model id>[:<effort>]: those seats are played by another model instead of Haiku.
 * Effort: the seat's own if given, else the model's default, else --effort.
 */
function seatModels(pairs: readonly string[] | undefined): Record<SeatId, { model: string; effort?: ModelEffort }> {
  return Object.fromEntries(
    (pairs ?? []).map((pair) => {
      const [seatId, spec] = pair.split("=");
      if (!seatId || !spec?.split(":")[0]) throw new Error(`--seat ${pair}: use <seat id>=<model id>[:<effort>], e.g. haiku-3=gemini-4-carbon or haiku-3=deepseek-v4-pro:high`);
      const { model, effort } = modelSpec(spec, `--seat ${pair}`);
      return [seatId, { model, ...(effort ? { effort } : {}) }];
    }),
  );
}

/** A Haiku seat recast for another model, with its effort: the seat's own, else the model's default, else --effort. */
function seatFor(seat: Seat, chosen: { model: string; effort?: ModelEffort }, matchEffort: ModelEffort | undefined): Seat {
  const m = SEAT_MODELS[chosen.model]!;
  const effort = chosen.effort ?? m.effort ?? matchEffort;
  return { ...seat, contestantId: m.contestantId, binding: { provider: m.provider, model: chosen.model, ...(effort ? { effort } : {}) } };
}


async function haikuMatch(seed: string, budget: string, effortFlag: string | undefined): Promise<void> {
  const budgetUsd = parseBudget(budget);
  if (effortFlag !== undefined && !EFFORTS.includes(effortFlag as ModelEffort)) {
    throw new Error(`--effort must be one of ${EFFORTS.join(", ")}`);
  }
  const effort = effortFlag as ModelEffort | undefined;
  const humanPerson: Person | undefined = values.human ? personFor(values.human, "--human") : undefined;
  let guidedSeat: SeatId | undefined;
  let puppetmasterPerson: Person | undefined;
  if (values.guide) {
    const [seatId, personId] = values.guide.split("=");
    if (!seatId || !personId) throw new Error(`--guide ${values.guide}: use <seat id>=<person id>, e.g. gptsol=test-puppetmaster`);
    guidedSeat = seatId;
    puppetmasterPerson = personFor(personId, "--guide");
  }
  if (humanPerson && guidedSeat) throw new Error("use --human or --guide, not both: one person seeing two seats' views would be unfair");
  const named = values.players !== undefined;
  if (named && values.seat?.length) throw new Error("use --players or --seat, not both");
  const models = seatModels(values.seat);
  const humanSeatObj: Seat | undefined = humanPerson
    ? { seatId: seatIdOf(humanPerson.displayName), contestantId: humanPerson.id, displayName: humanPerson.displayName, agentKind: "human" }
    : undefined;
  const humanSeat = humanSeatObj?.seatId;
  let base: Seat[];
  if (named) {
    const modelList = playerSeats(values.players!, effort);
    base = humanSeatObj ? [...modelList, humanSeatObj] : modelList;
    if (base.length !== 8 && values.wolves === undefined) throw new Error(`--players: ${base.length} players need --wolves (8 players use the default mix)`);
  } else {
    const haikus = haikuSeats(effort).map((s): Seat => (models[s.seatId] ? seatFor(s, models[s.seatId]!, effort) : s));
    if (humanSeatObj) {
      // Replace one un-swapped Haiku seat so the table stays at eight under the human's own name (ADR 33).
      const replaceAt = haikus.findLastIndex((s) => !models[s.seatId]);
      if (replaceAt < 0) throw new Error("--human: every Haiku seat is already taken by --seat");
      haikus[replaceAt] = humanSeatObj;
    }
    base = haikus;
  }
  if (values.notes) throw new Error("--notes is now --minds (glossary: mind)");
  if (values.canon && values.memory) throw new Error("--canon needs a stored match: drop --memory");
  const seatList = base.map((s) => s.seatId).join(", ");
  for (const [flag, seat] of [["--guide", guidedSeat], ...Object.keys(models).map((m) => ["--seat", m] as const)] as const) {
    if (seat && !base.some((s) => s.seatId === seat)) throw new Error(`${flag}: no seat ${seat} (${seatList})`);
  }
  const seated = base.map((s): Seat => (s.seatId === guidedSeat && puppetmasterPerson ? { ...s, puppetmaster: puppetmasterPerson.id } : s));
  // Each AI seat loads its contestant's mind, and records the notebook revision it played with (ADR 17).
  const loaded = loadMinds(seated, { notebookDb: values["notebook-db"], mindsDir: values.minds });
  const HAIKU_SEATS = loaded.seats;
  const setup = { ...(loaded.override ? { mindsOverride: true } : {}) };
  if (values.canon) assertCanon({ moduleId: werewolf.id, rulesetVersion: werewolf.rulesetVersion, seats: HAIKU_SEATS, setup, databases: [values.db, values["notebook-db"]] });
  const viewer = humanSeat ?? guidedSeat;
  loadEnv();
  // Claude Haiku answers for every seat no other model takes; other providers only when a seat needs them.
  const providers = createProviders(["anthropic", ...HAIKU_SEATS.flatMap((s) => (s.binding ? [s.binding.provider] : []))]);
  const provider = providers["anthropic"] as ModelProvider;

  const sqlite = values.memory ? undefined : createSqliteEventStore(values.db);
  const store: EventStore = sqlite ?? createMemoryEventStore();
  const telemetryDb = createSqliteTelemetry(values.memory ? ":memory:" : values.db);
  const episodeId = `werewolf-${named ? "" : "haiku-"}${seed}-${Date.now().toString(36)}`;
  const controller = new AbortController();
  const config = parseConfig({ ...configInput, ...roleMixFor(HAIKU_SEATS.length) });
  // Spend cap. Live warnings stay off the terminal when a human is at it: the seat and the request kind
  // would tell them another seat's role.
  const { telemetry, spend } = spendCap({ budgetUsd, sink: telemetryDb, controller, warn: viewer ? () => {} : console.log });

  const kit = werewolfPromptKit(config, HAIKU_SEATS.map((s) => s.seatId));
  // Every player is told who is at the table; a human is named as themselves, a guided seat is not singled out (ADR 22, ADR 33).
  const castNote = named
    ? namedCastNote(HAIKU_SEATS, guidedSeat)
    : Object.keys(models).length
      ? mixedCastNote(HAIKU_SEATS, guidedSeat)
      : haikuCastNote(HAIKU_SEATS, guidedSeat);
  const terminal = viewer ? createTerminalInput() : undefined;
  // Closing the terminal (Ctrl-D) ends the match: nobody is left to answer for the seat.
  terminal?.onClose(() => {
    if (!controller.signal.aborted) controller.abort(new Error("the terminal closed"));
  });
  // The guided seat's direction for each night and day: asked for the first time it acts in that
  // night or day, appended as a `direction_given` event by the runner, then reused via the log.
  const askedPhases = new Set<string>();
  const directionFor = async (seat: SeatId, view: SeatView): Promise<string | undefined> => {
    const started = [...view.events].reverse().find((e) => e.event.type === "phase_started")?.event as { round: number; phase: string } | undefined;
    if (!started || !terminal || seat !== guidedSeat) return undefined;
    const when = started.phase === "night" ? "night" : "day";
    const key = `${started.round}:${when}`;
    if (askedPhases.has(key)) return undefined;
    askedPhases.add(key);
    const name = seatNames(view.events).name(seat);
    const answer = await terminal.question(`\n>>> Direction for ${name}, round ${started.round} ${when} (Enter to let it decide): `);
    return answer.trim() || undefined;
  };
  const agents: Record<SeatId, Agent> = Object.fromEntries(
    HAIKU_SEATS.map((seat) => [
      seat.seatId,
      seat.seatId === humanSeat && terminal
        ? createTerminalHumanAgent({ input: terminal, print: (line) => console.log(line), kit })
        : createAIAgent({
            episodeId,
            seat,
            provider: (seat.binding && providers[seat.binding.provider]) ?? provider,
            // An all-Haiku match keeps its old wording ("Claude Haiku"); every other seat is told its model's name.
            identity: { contestantName: (seat.binding && seat.binding.model !== "claude-haiku-5-5" ? SEAT_MODELS[seat.binding.model]?.name : undefined) ?? (named ? "Claude Haiku 5.5" : "Claude Haiku"), castNote },
            kit,
            ...(loaded.minds[seat.seatId] !== undefined ? { mind: loaded.minds[seat.seatId] } : {}),
            maxOutputTokens: MAX_OUTPUT_TOKENS,
            telemetry,
            onFatal: (error) => controller.abort(error),
          }),
    ]),
  );

  const { onEvent } = createTerminalView({ ...(viewer ? { viewer } : {}), kit, describe: describeWerewolfEvent, quiet: values.quiet });

  const cap = budgetLabel(budgetUsd);
  const mixBase = values.wolves !== undefined ? `${values.wolves} wolves${withJester ? " and a jester" : ""}` : withJester ? "with a jester" : "default mix";
  const mindCount = Object.keys(loaded.minds).length;
  const memory = `${mindCount ? `minds for ${mindCount} players${loaded.override ? " (from files)" : ""}` : loaded.noNotebookDb ? `no minds (no Memory DB at ${loaded.noNotebookDb})` : "no minds"}${values.canon ? ", canon" : ""}`;
  const swapped = Object.entries(models).map(([seat, m]) => {
    const effort = m.effort ?? SEAT_MODELS[m.model]!.effort ?? effortFlag;
    return `${SEAT_MODELS[m.model]!.name} in ${seat}${effort ? ` (effort ${effort})` : ""}`;
  });
  const who = named
    ? HAIKU_SEATS.map((s) => `${s.displayName}${s.agentKind === "human" ? " (you)" : s.binding?.effort ? ` (effort ${s.binding.effort})` : ""}`).join(", ") + (guidedSeat && puppetmasterPerson ? `; ${guidedSeat} guided by ${puppetmasterPerson.displayName}` : "")
    : swapped.length
    ? `${listed(swapped)}, Claude Haiku 5.5 in the other seats${humanPerson ? `, ${humanPerson.displayName} (you)` : ""}${guidedSeat && puppetmasterPerson ? `, ${guidedSeat} guided by ${puppetmasterPerson.displayName}` : ""}`
    : humanPerson
    ? `Claude Haiku 5.5 in 7 seats, ${humanPerson.displayName} (you)`
    : guidedSeat && puppetmasterPerson
      ? `Claude Haiku 5.5 in all 8 seats, ${guidedSeat} guided by ${puppetmasterPerson.displayName}`
      : "Claude Haiku 5.5 in all 8 seats";
  for (const line of formatStartLines({ episodeId, who, mixBase, seatPins, effort, memory, seed, cap, ...(viewer ? { viewer } : {}) })) console.log(line);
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
    ...(values.canon ? { canon: true } : {}),
    ...(Object.keys(setup).length ? { setup } : {}),
    ...(guidedSeat ? { direction: directionFor } : {}),
    signal: controller.signal,
    onEvent,
  });
  const seconds = (performance.now() - started) / 1000;
  const logPath = writeMatchLog(values.logs, result.events, describeWerewolfEvent);
  const totals = telemetryDb.totals(episodeId);
  telemetryDb.close();
  terminal?.close();

  console.log(
    `\n${episodeId}: ${summarise(result.ending)} · ${result.events.length} events in ${seconds.toFixed(0)} s` +
      spendReport(spend, totals, { logPath, ...(sqlite ? { db: values.db } : {}) }),
  );
  await afterMatch(episodeId, sqlite, budgetUsd);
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
