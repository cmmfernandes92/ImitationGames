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

/**
 * A linked episode as every reader sees it: its canon flag and its lock are its match's (ADR 11, ADR 28). Its
 * own columns hold none. `match` is the episode it is linked to, if the store has it.
 */
export function withMatchCanon(episode: EpisodeRecord, match: EpisodeRecord | undefined): EpisodeRecord {
  if (!episode.linkedTo) return episode;
  const { canon: _canon, canonLockedBy: _lockedBy, ...own } = episode;
  return { ...own, ...(match?.canon ? { canon: true } : {}), ...(match?.canonLockedBy ? { canonLockedBy: match.canonLockedBy } : {}) };
}

/** Refuses setting canon on a linked episode: it follows its match (ADR 11). */
export function assertCanonSettable(episode: EpisodeRecord): void {
  if (episode.linkedTo) throw new Error(`episode ${episode.episodeId} follows the canon flag of its match ${episode.linkedTo} (ADR 11): set it there`);
}
