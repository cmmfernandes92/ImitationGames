// Running a prepared town hall headless, in turn (ADR 28): the `town-hall run` command and a match's --aftermath.
// Moderated needs the host, so it runs only on the Game Server.
import { randomBytes } from "node:crypto";
import { createSeatAgents, matchLog, matchLogLine, runEpisode, seatNames, type SeatNames } from "@ig/core/application";
import type { CoreEvent, EventEnvelope, Seat } from "@ig/core/domain";
import type { Agent, Clock, EventStore, PreparedEpisode } from "@ig/core/ports";
import type { LineInput } from "./human.ts";
import { createTerminalInput } from "./terminal-input.ts";
import { prepareTownHall, problemLines } from "./town-hall-prepare.ts";
import { createProviders, loadEnv, spendCap } from "@ig/adapters/providers";
import { writeMatchLog } from "@ig/adapters/match-log-file";
import { createSqliteTelemetry } from "@ig/adapters/sqlite-telemetry";
import { parseConfig, townHall, type TownHallConfig } from "@ig/town-hall";
import { describeTownHallEvent } from "@ig/town-hall/presentation";
import { townHallPromptKit } from "@ig/town-hall/prompt";
import { scriptedTownHallAgents } from "@ig/town-hall/scripted";
import { budgetLabel, MAX_OUTPUT_TOKENS, spendReport } from "./model-run.ts";

export interface RunOptions {
  readonly store: EventStore;
  /** The Match DB file, for telemetry; ":memory:" for none kept. */
  readonly db: string;
  readonly logs: string;
  readonly budgetUsd: number;
  readonly quiet: boolean;
  readonly clock: Clock;
  readonly print?: (line: string) => void;
  /** Where a human seat's words come from; the terminal by default. */
  readonly humanInput?: LineInput;
}

/**
 * A human seat in a town hall (allowed in an aftermath): it says what it types, and names whoever its
 * words name. Everything said there is public, so the terminal's log already shows the human what the others hear.
 */
export function terminalSpeaker(input: LineInput, print: (line: string) => void): Agent {
  return {
    async act(view, request) {
      const started = view.events.find((e) => e.event.type === "episode_started")?.event as Extract<CoreEvent, { type: "episode_started" }> | undefined;
      const seats = started?.seats ?? [];
      print("\n──────── YOUR TURN TO SPEAK ────────");
      if (request.repair) print(`Your last answer was rejected: ${request.repair}. Try again.`);
      const text = (await input.question("What do you say? (Enter to say nothing) ")).trim();
      const lower = text.toLowerCase();
      const mentions = seats.filter((s) => s.seatId !== view.seat && lower.includes(s.displayName.toLowerCase())).map((s) => s.seatId);
      return { text, mentions };
    },
  };
}

/** Runs a prepared town hall in turn, headless. Refuses moderated: that needs the host. */
export async function runPreparedTownHall(prepared: Extract<PreparedEpisode, { ok: true }>, options: RunOptions) {
  const print = options.print ?? console.log;
  const config: TownHallConfig = parseConfig(prepared.config);
  if (config.floor === "moderated" || config.then) throw new Error("moderated needs the host: npm run server -- --town-hall …");
  const seats: readonly Seat[] = prepared.seats;
  const seed = randomBytes(4).toString("hex");
  const episodeId = `town-hall-${config.kind}-${seed}-${Date.now().toString(36)}`;
  const kit = townHallPromptKit(config, seats.map((s) => s.seatId));
  const ai = seats.filter((s) => s.agentKind === "ai");
  if (ai.length) loadEnv();
  const providers = createProviders(ai.flatMap((s) => (s.binding ? [s.binding.provider] : [])));
  const telemetryDb = createSqliteTelemetry(options.db);
  const controller = new AbortController();
  const { telemetry, spend } = spendCap({ budgetUsd: options.budgetUsd, sink: telemetryDb, controller, warn: print });
  const listening = new Set(config.listening);
  const scripted = scriptedTownHallAgents(seats, seed);
  const terminal = seats.some((s) => s.agentKind === "human" && !listening.has(s.seatId)) && !options.humanInput ? createTerminalInput() : undefined;
  const humanInput = options.humanInput ?? terminal;
  const agents = createSeatAgents({
    episodeId,
    seats,
    providers,
    kit,
    minds: prepared.minds,
    contestantNames: prepared.contestantNames,
    ...(prepared.castNote ? { castNote: prepared.castNote } : {}),
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    telemetry,
    onFatal: (error) => controller.abort(error),
    other: (seat) => (seat.agentKind === "human" && humanInput ? terminalSpeaker(humanInput, print) : scripted[seat.seatId]!),
  });
  terminal?.onClose(() => {
    if (!controller.signal.aborted) controller.abort(new Error("the terminal closed"));
  });

  let names: SeatNames | undefined;
  const onEvent = (envelope: EventEnvelope) => {
    names ??= seatNames([envelope]);
    if (options.quiet) return;
    const line = matchLogLine(envelope, describeTownHallEvent, names);
    if (line !== undefined) print(line);
  };
  const mindCount = Object.keys(prepared.minds).length;
  print(`${episodeId}: ${config.kind === "aftermath" ? "an aftermath" : "a gathering"}${prepared.linkedTo ? ` after ${prepared.linkedTo}` : ""}, in turn: ${seats.map((s) => s.displayName).join(", ")}; ${mindCount ? `minds for ${mindCount}` : "no minds"}${prepared.canon ? ", canon" : ""}; ${budgetLabel(options.budgetUsd)}\n`);
  const result = await runEpisode({
    module: townHall,
    episodeId,
    seed,
    config,
    seats,
    agents,
    store: options.store,
    clock: options.clock,
    telemetry,
    ...(prepared.canon && !prepared.linkedTo ? { canon: true } : {}),
    ...(prepared.linkedTo ? { linkedTo: prepared.linkedTo } : {}),
    signal: controller.signal,
    onEvent,
  });
  terminal?.close();
  const logPath = writeMatchLog(options.logs, result.events, describeTownHallEvent);
  const totals = telemetryDb.totals(episodeId);
  telemetryDb.close();
  print(`\n${episodeId}: ${result.ending.kind}${result.ending.kind !== "outcome" ? ` (${result.ending.reason})` : ""}${spendReport(spend, totals, { logPath, db: options.db })}`);
  return { result, episodeId, log: matchLog(result.events, describeTownHallEvent) };
}

/**
 * A match command's --aftermath (ADR 28): the aftermath of the match just played, everyone once in turn, with the
 * same cast and bindings. A scripted match gets a scripted aftermath.
 */
export async function runAftermath(matchId: string, options: RunOptions & { readonly notebookDb: string; readonly mindsDir?: string | undefined }) {
  loadEnv();
  const prepared = prepareTownHall(options.store, { kind: "aftermath", after: matchId, db: options.db, notebookDb: options.notebookDb, ...(options.mindsDir ? { mindsDir: options.mindsDir } : {}) });
  if (!prepared.ok) throw new Error(`no aftermath for ${matchId}:\n- ${problemLines(prepared.problems).join("\n- ")}`);
  (options.print ?? console.log)("");
  return runPreparedTownHall(prepared, options);
}
