import type { EventEnvelope } from "@ig/core/domain";
import type { EpisodeRecord } from "@ig/core/ports";

/** The rules every event store enforces: the log is append-only and `seq` is contiguous from 1. */
export function assertAppendable(episode: EpisodeRecord | undefined, length: number, envelope: EventEnvelope): void {
  if (!episode) throw new Error(`unknown episode ${envelope.episodeId}`);
  if (episode.status === "ended") throw new Error(`episode ${envelope.episodeId} has ended; its log is closed`);
  if (envelope.seq !== length + 1) {
    throw new Error(`episode ${envelope.episodeId}: expected seq ${length + 1}, got ${envelope.seq}`);
  }
}
