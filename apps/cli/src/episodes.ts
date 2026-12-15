/**
 * Episodes in the Match DB.
 *
 *   npm run episodes -- close <episode-id>   ends an episode left running by a stopped process, as aborted
 *   --db <file>                             the Match DB (default data/match.db)
 *
 * A stopped Game Server or CLI can leave an episode "running" for good, and a running aftermath blocks
 * reflection on its match (ADR 28). Closing it appends `episode_ended` and marks it ended, as the runner would.
 */
import { parseArgs } from "node:util";
import { createSqliteEventStore } from "@ig/adapters/sqlite-event-store";
import { closeStaleEpisode } from "./episodes-close.ts";

const { values, positionals } = parseArgs({ allowPositionals: true, options: { db: { type: "string", default: "data/match.db" } } });
const [command, id] = positionals;
if (command !== "close" || !id) throw new Error("usage: npm run episodes -- close <episode-id>");
const store = createSqliteEventStore(values.db);
try {
  closeStaleEpisode(store, id, new Date().toISOString());
  console.log(`${id}: closed as aborted`);
} finally {
  store.close();
}
