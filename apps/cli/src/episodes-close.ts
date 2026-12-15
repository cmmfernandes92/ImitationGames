import type { CoreEvent, Ending, EventEnvelope } from "@ig/core/domain";
import type { EventStore } from "@ig/core/ports";

/**
 * Ends an episode a stopped process left running, as aborted: appends `episode_ended` after its last event and marks
 * it ended, as the runner would have. Refuses one that has ended. The caller makes sure no process still runs it.
 */
export function closeStaleEpisode(store: EventStore, episodeId: string, at: string): void {
  const episode = store.getEpisode(episodeId);
  if (!episode) throw new Error(`no episode ${episodeId}`);
  if (episode.status === "ended") throw new Error(`${episodeId} has already ended`);
  const events = store.readEvents(episodeId);
  const last = events.at(-1);
  const ending: Ending = { kind: "aborted", reason: "closed after the process running it stopped" };
  store.append({
    id: `${episodeId}:${events.length + 1}`,
    episodeId,
    seq: events.length + 1,
    at: last?.at ?? { round: 0, phase: "setup" },
    audience: { seats: "all", spectator: true },
    event: { type: "episode_ended", ending } satisfies CoreEvent as EventEnvelope["event"],
  });
  store.finishEpisode(episodeId, ending, at);
}
