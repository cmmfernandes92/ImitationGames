import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { matchLog, type EventDescriber } from "@ig/core/application";
import type { EventEnvelope } from "@ig/core/domain";

/** Writes an episode's MatchLog projection to `<dir>/<episodeId>.txt` and returns the path. */
export function writeMatchLog(dir: string, events: readonly EventEnvelope[], describe: EventDescriber): string {
  const episodeId = events[0]?.episodeId;
  if (!episodeId) throw new Error("no events to write");
  mkdirSync(dir, { recursive: true });
  const path = join(dir, `${episodeId}.txt`);
  writeFileSync(path, `${matchLog(events, describe).join("\n")}\n`);
  return path;
}
