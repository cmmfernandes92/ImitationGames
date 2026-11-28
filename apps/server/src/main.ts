/**
 * Composition root for the Game Server (ADR 2, ADR 19): wires adapters into ports.
 * Plays a scripted match by default, with a live feed over WebSocket to the client.
 *
 *   npm run server                              builds the client, then serves http://localhost:8787 and runs a scripted match
 *   npm run server -- --rewatch <episode id>    shows one stored episode instead (temporary, ADR 24)
 *     --real-names                              with --rewatch: seats played by another model (--seat) show that model's name
 */
import { randomBytes } from "node:crypto";
import { fileURLToPath } from "node:url";
import { createEpisodeFeed, runEpisode } from "@ig/core/application";
import type { Clock } from "@ig/core/ports";
import { createSqliteEventStore } from "@ig/adapters/sqlite-event-store";
import { EpisodeBusyError, startTransport } from "@ig/adapters/transport";
import { werewolf } from "@ig/werewolf";
import { FAMOUS_WOLVES, scriptedAgents } from "@ig/werewolf/scripted";
import { rewatchEvents, withRealNames } from "./rewatch.ts";

const port = Number(process.env.PORT ?? 8787);
const dbPath = process.env.MATCH_DB ?? "data/match.db";
const staticDir = fileURLToPath(new URL("../../../packages/client/dist", import.meta.url));

const clock: Clock = { now: () => new Date().toISOString() };
const store = createSqliteEventStore(dbPath);
const feed = createEpisodeFeed();
let running = false;

async function startEpisode(requestedSeed: string | undefined) {
  if (running) throw new EpisodeBusyError();
  running = true;
  const seed = requestedSeed ?? randomBytes(4).toString("hex");
  const episodeId = `werewolf-${seed}-${Date.now().toString(36)}`;
  void runEpisode({
    module: werewolf,
    episodeId,
    seed,
    seats: FAMOUS_WOLVES,
    agents: scriptedAgents(FAMOUS_WOLVES, seed),
    store,
    clock,
    onEvent: feed.publish,
  })
    .then((result) => console.log(`${episodeId}: ${result.ending.kind}, ${result.events.length} events`))
    .catch((err: unknown) => console.error(`${episodeId} failed`, err))
    .finally(() => {
      running = false;
    });
  return { episodeId };
}

const transport = await startTransport({ feed, startEpisode, staticDir, port });
console.log(`Imitation Games on http://localhost:${transport.port} (match db: ${dbPath})`);

const rewatch = process.argv.includes("--rewatch") ? process.argv[process.argv.indexOf("--rewatch") + 1] : undefined;
if (rewatch) {
  // the whole log at once: the client's Director paces it
  const stored = rewatchEvents(store, rewatch);
  const events = process.argv.includes("--real-names") ? withRealNames(stored) : stored;
  for (const envelope of events) feed.publish(envelope);
  console.log(`rewatch: ${rewatch}, ${events.length} events`);
} else await startEpisode(undefined);

const shutdown = async () => {
  await transport.close();
  store.close();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
