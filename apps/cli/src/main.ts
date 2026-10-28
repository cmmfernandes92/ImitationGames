/**
 * Composition root for the CLI (ADR 2): the only place, with the server's, that knows
 * concrete adapters.
 *
 *   npm run match -- --seed 42            play one scripted match, store it, write its txt log
 *   npm run match -- --count 1000         play many scripted matches in memory and summarise them
 */
import { randomBytes } from "node:crypto";
import { parseArgs } from "node:util";
import { matchLog, runEpisode } from "@ig/core/application";
import type { Clock, EventStore } from "@ig/core/ports";
import { writeMatchLog } from "@ig/adapters/match-log-file";
import { createMemoryEventStore } from "@ig/adapters/memory-event-store";
import { createSqliteEventStore } from "@ig/adapters/sqlite-event-store";
import { werewolf, type WerewolfOutcome } from "@ig/werewolf";
import { describeWerewolfEvent } from "@ig/werewolf/presentation";
import { FAMOUS_WOLVES, scriptedAgents } from "@ig/werewolf/scripted";

const { values } = parseArgs({
  options: {
    seed: { type: "string" },
    count: { type: "string" },
    db: { type: "string", default: "data/match.db" },
    logs: { type: "string", default: "data/logs" },
    memory: { type: "boolean", default: false },
    quiet: { type: "boolean", default: false },
  },
});

const clock: Clock = { now: () => new Date().toISOString() };
const seed = values.seed ?? randomBytes(4).toString("hex");

if (values.count) {
  await batch(seed, Number(values.count));
} else {
  await single(seed);
}

async function single(seed: string): Promise<void> {
  const sqlite = values.memory ? undefined : createSqliteEventStore(values.db);
  const store: EventStore = sqlite ?? createMemoryEventStore();
  const episodeId = `werewolf-${seed}-${Date.now().toString(36)}`;
  const started = performance.now();
  const result = await runEpisode({
    module: werewolf,
    episodeId,
    seed,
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

async function batch(seed: string, count: number): Promise<void> {
  if (!Number.isInteger(count) || count < 1) throw new Error("--count needs a positive integer");
  const wins = { village: 0, wolves: 0 };
  let aborted = 0;
  let rounds = 0;
  const started = performance.now();
  for (let i = 0; i < count; i++) {
    const matchSeed = `${seed}-${i}`;
    const result = await runEpisode({
      module: werewolf,
      episodeId: `batch-${matchSeed}`,
      seed: matchSeed,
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
      `village ${wins.village} (${pct(wins.village)}) · wolves ${wins.wolves} (${pct(wins.wolves)}) · aborted ${aborted}\n` +
      `average length ${(rounds / count).toFixed(2)} rounds`,
  );
  if (aborted > 0) process.exitCode = 1;
}

function summarise(ending: { kind: string; outcome?: unknown; reason?: string }): string {
  if (ending.kind !== "outcome") return `${ending.kind}: ${ending.reason}`;
  const outcome = ending.outcome as WerewolfOutcome;
  return `the ${outcome.winningTeam} win (${outcome.reason})`;
}
