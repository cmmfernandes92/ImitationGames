/**
 * The town hall from the CLI (ADR 28; docs/social/town-hall/design.md).
 *
 *   npm run town-hall -- prepare --kind gathering --cast haiku,terra,hydrogen [--canon] --json
 *   npm run town-hall -- prepare --kind aftermath --after <match id> [--without <seat id>] [--then-moderated] --json
 *        prints the prepared episode (or the problems) as JSON on stdout: what the Game Server runs
 *   npm run town-hall -- run --kind aftermath --after <match id> [--without <seat id>]
 *   npm run town-hall -- run --kind gathering --cast haiku,terra --floor in-turn
 *        runs it headless, everyone once in turn (moderated needs the host: npm run server -- --town-hall …)
 *
 *   --without <seat id>               aftermaths only, repeatable: leave that seat out entirely
 *   --effort <seat id>=<effort>       aftermaths only, repeatable: that seat's effort here, instead of its match's
 *   --listen-humans                   mark every human seat as a listening seat (used by the Game Server)
 *   --scripted                        scripted speakers instead of models: free
 *   --opening "<line>"                a first line from the host
 *   --turns <n>                       turns of speech in all before it closes (default: one per seat, two when in turn goes on
 *                                     to moderated; stated in the prompts)
 *   --budget <dollars|none>           the spend cap for `run` (default 1)
 *   --db <file>  --notebook-db <file> the databases (defaults data/match.db, data/memory.db)
 *   --logs <dir>                      where `run` writes its txt log (default data/logs)
 */
import { parseArgs } from "node:util";
import type { Clock } from "@ig/core/ports";
import { loadEnv } from "@ig/adapters/providers";
import { createSqliteEventStore } from "@ig/adapters/sqlite-event-store";
import { DEFAULT_NOTEBOOK_DB } from "./memory-setup.ts";
import { parseBudget } from "./model-run.ts";
import { prepareTownHall, problemLines, type TownHallRequest } from "./town-hall-prepare.ts";
import { runPreparedTownHall } from "./town-hall-run.ts";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    kind: { type: "string" },
    cast: { type: "string" },
    after: { type: "string" },
    without: { type: "string", multiple: true },
    effort: { type: "string", multiple: true },
    "listen-humans": { type: "boolean", default: false },
    floor: { type: "string" },
    "then-moderated": { type: "boolean", default: false },
    opening: { type: "string" },
    turns: { type: "string" },
    canon: { type: "boolean", default: false },
    scripted: { type: "boolean", default: false },
    json: { type: "boolean", default: false },
    budget: { type: "string", default: "1" },
    db: { type: "string", default: "data/match.db" },
    "notebook-db": { type: "string", default: DEFAULT_NOTEBOOK_DB },
    logs: { type: "string", default: "data/logs" },
    quiet: { type: "boolean", default: false },
  },
});

function positiveInt(raw: string, flag: string): number {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) throw new Error(`${flag} needs a whole number of 1 or more`);
  return n;
}

const command = positionals[0];
if (command !== "prepare" && command !== "run") throw new Error("usage: npm run town-hall -- prepare|run --kind gathering|aftermath …");
const kind = values.kind ?? (values.after ? "aftermath" : "gathering");
if (kind !== "gathering" && kind !== "aftermath") throw new Error("--kind is gathering or aftermath");
const floor = values.floor;
if (floor !== undefined && floor !== "moderated" && floor !== "in-turn") throw new Error("--floor is moderated or in-turn");

const request: TownHallRequest = {
  kind,
  ...(values.cast ? { cast: values.cast.split(",").map((c) => c.trim()).filter(Boolean) } : {}),
  ...(values.after ? { after: values.after } : {}),
  ...(values.without?.length ? { without: values.without } : {}),
  ...(values.effort?.length ? { efforts: values.effort } : {}),
  ...(values["listen-humans"] ? { listenHumans: true } : {}),
  ...(floor ? { floor } : {}),
  ...(values["then-moderated"] ? { thenModerated: true } : {}),
  ...(values.opening ? { opening: values.opening } : {}),
  ...(values.turns ? { turns: positiveInt(values.turns, "--turns") } : {}),
  canon: values.canon,
  scripted: values.scripted,
  db: values.db,
  notebookDb: values["notebook-db"],
};

// The keys come from .env: prepare checks every key a seat needs before anything runs.
loadEnv();
const store = createSqliteEventStore(values.db);
try {
  const prepared = prepareTownHall(store, request);
  if (command === "prepare") {
    // stdout carries only the JSON: the Game Server reads it.
    if (values.json) process.stdout.write(`${JSON.stringify(prepared)}\n`);
    else if (prepared.ok) console.log(`ready: ${kind === "aftermath" ? "an aftermath" : "a gathering"} of ${prepared.seats.map((s) => s.displayName).join(", ")}${prepared.canon ? ", canon" : ""}`);
    if (!prepared.ok) {
      if (!values.json) for (const line of problemLines(prepared.problems)) console.error(line);
      process.exitCode = 1;
    }
  } else {
    if (!prepared.ok) {
      for (const line of problemLines(prepared.problems)) console.error(line);
      process.exitCode = 1;
    } else {
      const clock: Clock = { now: () => new Date().toISOString() };
      const { result } = await runPreparedTownHall(prepared, { store, db: values.db, logs: values.logs, budgetUsd: parseBudget(values.budget), quiet: values.quiet, clock });
      if (result.ending.kind === "aborted") process.exitCode = 1;
    }
  }
} finally {
  store.close();
}
