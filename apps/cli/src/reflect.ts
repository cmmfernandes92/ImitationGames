/**
 * Reflection from the CLI (docs/memory/design.md; ADR 26): every AI contestant of a canon, ended episode reflects on
 * it and updates its notebook, in parallel. Contestants who already completed a reflection on it are skipped, so
 * running it again retries only the sessions that failed.
 *
 *   npm run reflect -- <episode-id>
 *   --db <file>            the Match DB (default data/match.db)
 *   --notebook-db <file>   the Memory DB (default data/memory.db)
 *   --budget <dollars>     the cost cap for each session (default 1)
 *   --max-turns <n>        the turn cap for each session (default 30)
 *   --effort <effort>      one effort for every session (default: each contestant's effort in the match)
 *
 * Real API calls: keys in .env.
 */
import { parseArgs } from "node:util";
import type { ModelEffort } from "@ig/core/domain";
import type { Clock } from "@ig/core/ports";
import { createSqliteEventStore } from "@ig/adapters/sqlite-event-store";
import { createSqliteMemoryStore } from "@ig/adapters/sqlite-memory-store";
import { createSqliteTelemetry } from "@ig/adapters/sqlite-telemetry";
import { DEFAULT_NOTEBOOK_DB } from "./memory-setup.ts";
import { createProviders, loadEnv } from "./model-run.ts";
import { reflectEpisode } from "./reflect-run.ts";
import { EFFORTS } from "./seat-models.ts";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    db: { type: "string", default: "data/match.db" },
    "notebook-db": { type: "string", default: DEFAULT_NOTEBOOK_DB },
    budget: { type: "string", default: "1" },
    "max-turns": { type: "string", default: "30" },
    effort: { type: "string" },
  },
});

const clock: Clock = { now: () => new Date().toISOString() };
const episodeId = positionals[0];
if (!episodeId) throw new Error("usage: npm run reflect -- <episode-id>");
const costCapUsd = Number(values.budget);
const maxTurns = Number(values["max-turns"]);
if (!(costCapUsd > 0) || !Number.isInteger(maxTurns) || maxTurns < 1) throw new Error("--budget needs a positive number of dollars, --max-turns a positive whole number");
const effort = values.effort as ModelEffort | undefined;
if (effort !== undefined && !EFFORTS.includes(effort)) throw new Error(`--effort is one of ${EFFORTS.join(", ")}`);

loadEnv();
const store = createSqliteEventStore(values.db);
const memory = createSqliteMemoryStore(values["notebook-db"]);
const telemetry = createSqliteTelemetry(values.db);
const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

try {
  const result = await reflectEpisode({
    store,
    memory,
    providerFor: (name) => createProviders([name])[name],
    telemetry,
    episodeId,
    databases: [values.db, values["notebook-db"]],
    clock,
    runId: `reflect-${Date.now().toString(36)}`,
    pid: process.pid,
    alive,
    costCapUsd,
    maxTurns,
    ...(effort ? { effort } : {}),
  });
  if (result.staleFailed) console.log(`${result.staleFailed} session(s) left running by a stopped process are now marked failed.`);
  if (result.done.length) console.log(`Already reflected: ${result.done.join(", ")}.`);
  if (!result.outcomes.length) console.log(`${episodeId}: nothing to reflect.`);
  for (const o of result.outcomes) {
    console.log(
      `${o.contestantId.padEnd(16)} ${o.status.padEnd(9)} ${String(o.turns).padStart(2)} turns, ${String(o.toolCalls).padStart(2)} tool calls (${o.toolErrors} errors), $${o.costUsd.toFixed(4)}, mind ${o.mindChars} chars${o.mindChanged ? " (changed)" : ""}${o.guardFired ? ", asked before finishing" : ""}${o.error ? ` — ${o.error}` : ""}`,
    );
  }
  if (result.outcomes.length) {
    const failed = result.outcomes.some((o) => o.status === "failed");
    console.log(`\nTotal $${result.outcomes.reduce((sum, o) => sum + o.costUsd, 0).toFixed(4)}. ${failed ? "Run it again to retry the failed sessions." : "Done."}`);
    if (failed) process.exitCode = 1;
  }
} finally {
  telemetry.close();
  memory.close();
}
