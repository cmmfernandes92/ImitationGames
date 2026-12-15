/**
 * The canon flag after an episode (ADR 11; docs/memory/design.md). Switching it on runs the same checks as `--canon`
 * at the start. Once a reflection has read the episode, the flag is locked.
 *
 *   npm run canon -- <episode-id>          show the flag
 *   npm run canon -- <episode-id> on|off   set it
 *   npm run canon -- list                  every episode with its flag
 *   --db <file>  --notebook-db <file>      the databases (defaults data/match.db, data/memory.db)
 */
import { parseArgs } from "node:util";
import { createSqliteEventStore } from "@ig/adapters/sqlite-event-store";
import { DEFAULT_NOTEBOOK_DB, setCanonChecked } from "./memory-setup.ts";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    db: { type: "string", default: "data/match.db" },
    "notebook-db": { type: "string", default: DEFAULT_NOTEBOOK_DB },
  },
});

const [id, value] = positionals;
if (!id) throw new Error("usage: npm run canon -- <episode-id> [on|off], or npm run canon -- list");
const store = createSqliteEventStore(values.db);
const flag = (e: { canon?: boolean; canonLockedBy?: string }) => `${e.canon ? "canon" : "not canon"}${e.canonLockedBy ? ` (locked by ${e.canonLockedBy})` : ""}`;

if (id === "list") {
  for (const e of store.listEpisodes()) console.log(`${e.episodeId.padEnd(44)} ${e.moduleId.padEnd(13)} ${e.rulesetVersion.padEnd(16)} ${e.status.padEnd(8)} ${flag(e)}`);
} else {
  if (!store.getEpisode(id)) throw new Error(`no episode ${id} in ${values.db}`);
  if (value === "on" || value === "off") {
    setCanonChecked(store, id, value === "on", [values.db, values["notebook-db"]]);
  } else if (value !== undefined) {
    throw new Error("the value is on or off");
  }
  console.log(`${id}: ${flag(store.getEpisode(id)!)}`);
}
